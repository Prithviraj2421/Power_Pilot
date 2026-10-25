import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisStream, parseSse } from './analysisStream';
import type { StreamFrame } from '../types';

const stage = (n: number, status: string) => `event: stage\ndata: ${JSON.stringify({ stage: n, label: 'L', status, summary: 's', facts: [], extra: {}, duration_ms: null })}\n\n`;
const done = `event: done\ndata: ${JSON.stringify({ status: 'success', dataset: { dataset_id: 'abc' }, result: {}, reused: false })}\n\n`;

describe('parseSse', () => {
  it('reads complete frames and keeps the unfinished tail', () => {
    const { frames, rest } = parseSse(stage(1, 'running') + stage(1, 'done') + 'event: stage\ndata: {"stage"');
    expect(frames.map((f) => (f.event === 'stage' ? f.data.status : f.event))).toEqual(['running', 'done']);
    expect(rest).toBe('event: stage\ndata: {"stage"');
  });

  it('gives the same frames however the text is cut', () => {
    const whole = stage(1, 'running') + stage(1, 'done') + done;
    const expected = parseSse(whole).frames;
    for (let cut = 1; cut < whole.length; cut += 7) {
      const first = parseSse(whole.slice(0, cut));
      const second = parseSse(first.rest + whole.slice(cut));
      expect([...first.frames, ...second.frames]).toEqual(expected);
    }
  });

  it('accepts CRLF line endings', () => {
    expect(parseSse(stage(2, 'done').replace(/\n/g, '\r\n')).frames).toHaveLength(1);
  });

  it('drops frames it does not know or cannot read instead of guessing', () => {
    const { frames } = parseSse('event: ping\ndata: {}\n\n' + 'event: stage\ndata: not json\n\n' + ': a comment\n\n' + stage(3, 'done'));
    expect(frames).toHaveLength(1);
  });
});

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(generator: AsyncGenerator<StreamFrame>): Promise<StreamFrame[]> {
  const out: StreamFrame[] = [];
  for await (const frame of generator) out.push(frame);
  return out;
}

describe('AnalysisStream', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uploads the file and yields frames even when a frame is split between network chunks', async () => {
    const text = stage(1, 'running') + stage(1, 'done') + done;
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: streamOf([text.slice(0, 40), text.slice(40, 200), text.slice(200)]) });
    vi.stubGlobal('fetch', fetchMock);

    const frames = await collect(AnalysisStream.upload(new File(['a,b'], 'shop.csv')));

    expect(frames.map((f) => f.event)).toEqual(['stage', 'stage', 'done']);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/datasets\/stream$/);
    expect(init.method).toBe('POST');
    expect((init.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('sends the answers as JSON to the confirm stream', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: streamOf([done]) });
    vi.stubGlobal('fetch', fetchMock);

    await collect(AnalysisStream.confirm('abc', { column_overrides: { earnings: 'cost' } }));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/datasets\/abc\/confirm\/stream$/);
    expect(JSON.parse(init.body)).toEqual({ column_overrides: { earnings: 'cost' } });
  });

  it('throws the server message when the request is refused before the stream starts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ detail: 'The uploaded file is empty.' }) }));
    await expect(collect(AnalysisStream.upload(new File([''], 'x.csv')))).rejects.toThrow('The uploaded file is empty.');
  });

  it('says what happened when the refusal has no message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject(new Error('no body')) }));
    await expect(collect(AnalysisStream.upload(new File(['a'], 'x.csv')))).rejects.toThrow('The server answered 502.');
  });
});
