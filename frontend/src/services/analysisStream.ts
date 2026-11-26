import { BASE_URL } from '../api/apiClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { notifyAccessRefused, sessionHeaders } from './session';
import type { ConfirmAnswers, StreamFrame } from '../types';

/**
 * Splits server-sent events out of text that arrives in arbitrary pieces. `rest` is the unfinished tail: pass it back in front of the next piece.
 * A frame ends at a blank line; frames with an unknown event name or broken JSON are dropped rather than guessed at.
 */
export function parseSse(buffer: string): { frames: StreamFrame[]; rest: string } {
  const text = buffer.replace(/\r\n/g, '\n');
  const blocks = text.split('\n\n');
  const rest = blocks.pop() ?? '';
  const frames: StreamFrame[] = [];
  for (const block of blocks) {
    let event = '';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!event || data.length === 0 || !['stage', 'done', 'error'].includes(event)) continue;
    try {
      frames.push({ event, data: JSON.parse(data.join('\n')) } as StreamFrame);
    } catch {
      /* a frame that is not JSON is not an event */
    }
  }
  return { frames, rest };
}

async function failureMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string };
    if (typeof body.detail === 'string') return body.detail;
  } catch {
    /* not JSON */
  }
  return `The server answered ${response.status}.`;
}

/** Reads a stream response to the end, yielding each frame as it arrives. Throws if the server refuses the request before the stream starts. */
async function* readFrames(response: Response): AsyncGenerator<StreamFrame> {
  if (!response.ok) {
    const message = await failureMessage(response);
    if (response.status === 401 && /access code/i.test(message)) notifyAccessRefused();
    throw new Error(message);
  }
  if (!response.body) throw new Error('This browser cannot read a streamed response.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const parsed = parseSse(rest + decoder.decode(value, { stream: true }));
      rest = parsed.rest;
      yield* parsed.frames;
    }
    const tail = parseSse(rest + decoder.decode() + '\n\n');
    yield* tail.frames;
  } finally {
    reader.releaseLock();
  }
}

export class AnalysisStream {
  /** Upload a file and analyse it, yielding the pipeline's progress and then the result. */
  public static async *upload(file: File, signal?: AbortSignal): AsyncGenerator<StreamFrame> {
    const form = new FormData();
    form.append('file', file);
    const response = await fetch(`${BASE_URL}${API_ENDPOINTS.DATASETS.REGISTER_STREAM}`, { method: 'POST', body: form, headers: sessionHeaders(), signal });
    yield* readFrames(response);
  }

  /** Re-run an analysis with a person's answers; stage 1 is kept from the first run. */
  public static async *confirm(datasetId: string, answers: ConfirmAnswers, signal?: AbortSignal): AsyncGenerator<StreamFrame> {
    const response = await fetch(`${BASE_URL}${API_ENDPOINTS.DATASETS.CONFIRM_STREAM(datasetId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...sessionHeaders() },
      body: JSON.stringify(answers),
      signal,
    });
    yield* readFrames(response);
  }
}
