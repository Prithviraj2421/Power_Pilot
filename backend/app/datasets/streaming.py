"""Runs a pipeline job on a worker thread and turns its progress into a stream of server-sent events.

The pipeline is synchronous and CPU-bound, so it runs in a thread; its stage callback puts events on a queue and the response generator yields them as
they arrive. Closing the generator (the browser went away) stops the job at its next stage boundary. Nothing is stored: the stream is the response.

Frames follow the SSE format: ``event: stage`` with the stage event as JSON, then one ``event: done`` with the payload the plain endpoint would have
returned, or ``event: error`` with a client-safe message.
"""

from __future__ import annotations

import json
import queue
import threading
from typing import Any, Callable, Iterator

from fastapi.encoders import jsonable_encoder

from app.common.logger import get_logger
from app.datasets.service import DatasetError
from app.pipeline.stage_events import Callback, StageEvent

logger = get_logger("DatasetStreaming")

_END = object()


class _Cancelled(Exception):
    """Raised inside the worker when the client has gone, to stop the pipeline at the next stage boundary."""


def frame(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(jsonable_encoder(data))}\n\n"


def stream_job(job: Callable[[Callback], dict[str, Any]]) -> Iterator[str]:
    """SSE frames for ``job(on_stage)``. ``job`` returns the ``done`` payload; a ``DatasetError`` becomes an ``error`` frame with its message."""
    events: "queue.Queue[Any]" = queue.Queue()
    cancelled = threading.Event()
    saw_stage = threading.Event()

    def on_stage(event: StageEvent) -> None:
        if cancelled.is_set():
            raise _Cancelled()
        saw_stage.set()
        events.put(("stage", event.to_dict()))

    def work() -> None:
        try:
            payload = job(on_stage)
            events.put(("done", {**payload, "reused": not saw_stage.is_set()}))
        except _Cancelled:
            logger.info("Client disconnected; the analysis was stopped")
        except DatasetError as exc:
            events.put(("error", {"message": str(exc)}))
        except Exception as exc:  # noqa: BLE001 - the stream must end with a frame, whatever went wrong
            logger.exception("Streaming analysis failed")
            events.put(("error", {"message": "The analysis failed. Please check the file and try again.", "detail": type(exc).__name__}))
        finally:
            events.put(_END)

    worker = threading.Thread(target=work, name="analysis-stream", daemon=True)
    worker.start()
    try:
        while True:
            item = events.get()
            if item is _END:
                return
            name, data = item
            yield frame(name, data)
    finally:
        cancelled.set()
