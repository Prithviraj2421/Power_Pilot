import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalysisStream } from './analysisStream';
import { ACCESS_HEADER, OWNER_HEADER, onAccessRefused, setAccessCode, setServerFlags } from './session';

function sseResponse(): Response {
  return new Response('event: done\ndata: {"dataset": {}, "result": {}}\n\n', { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

async function drain(generator: AsyncGenerator<unknown>): Promise<void> {
  for await (const frame of generator) void frame;
}

describe('the streamed requests carry the session headers', () => {
  beforeEach(() => {
    localStorage.clear();
    setAccessCode('the-code');
    setServerFlags({ accessRequired: true, ownerRequired: true });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    setServerFlags({ accessRequired: false, ownerRequired: false });
  });

  it('on an upload, without setting a content type (the browser must choose the multipart boundary)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(sseResponse());

    await drain(AnalysisStream.upload(new File(['a,b\n1,2'], 'a.csv')));

    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers[ACCESS_HEADER]).toBe('the-code');
    expect(headers[OWNER_HEADER]).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('on a confirmation, next to its JSON content type', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(sseResponse());

    await drain(AnalysisStream.confirm('abc', { column_overrides: {} } as never));

    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers[ACCESS_HEADER]).toBe('the-code');
  });

  it('and a refused access code reaches the gate instead of just failing the upload', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'That access code is not right.' }), { status: 401 }));
    const refused = vi.fn();
    const stop = onAccessRefused(refused);

    await expect(drain(AnalysisStream.upload(new File(['x'], 'a.csv')))).rejects.toThrow(/access code/);
    stop();

    expect(refused).toHaveBeenCalledTimes(1);
  });
});
