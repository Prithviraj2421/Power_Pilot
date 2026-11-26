import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { apiClient } from './apiClient';
import { ACCESS_HEADER, OWNER_HEADER, onAccessRefused, setAccessCode, setServerFlags } from '../services/session';

describe('apiClient and the session headers', () => {
  let seen: InternalAxiosRequestConfig | undefined;
  const original = apiClient.defaults.adapter;

  const answer = (status: number, data: unknown) => async (config: InternalAxiosRequestConfig) => {
    seen = config;
    const response = { data, status, statusText: String(status), headers: {}, config };
    if (status >= 400) throw Object.assign(new Error('failed'), { isAxiosError: true, response, config });
    return response;
  };

  beforeEach(() => {
    localStorage.clear();
    seen = undefined;
    setServerFlags({ accessRequired: false, ownerRequired: false });
  });
  afterEach(() => {
    apiClient.defaults.adapter = original;
    localStorage.clear();
  });

  it('adds the access code and the owner id to a request when the server wants them', async () => {
    apiClient.defaults.adapter = answer(200, {}) as AxiosRequestConfig['adapter'];
    setAccessCode('the-code');
    setServerFlags({ accessRequired: true, ownerRequired: true });

    await apiClient.get('/api/v1/datasets');

    expect(seen?.headers.get(ACCESS_HEADER)).toBe('the-code');
    expect(String(seen?.headers.get(OWNER_HEADER))).toMatch(/^[A-Za-z0-9-]{16,64}$/);
  });

  it('adds nothing on a server that wants nothing', async () => {
    apiClient.defaults.adapter = answer(200, {}) as AxiosRequestConfig['adapter'];

    await apiClient.get('/api/v1/datasets');

    expect(seen?.headers.get(ACCESS_HEADER)).toBeUndefined();
    expect(seen?.headers.get(OWNER_HEADER)).toBeUndefined();
  });

  it('tells the access gate when the server refuses the code, so it can ask again', async () => {
    apiClient.defaults.adapter = answer(401, { detail: 'That access code is not right.' }) as AxiosRequestConfig['adapter'];
    const refused = vi.fn();
    const stop = onAccessRefused(refused);

    await expect(apiClient.get('/api/v1/datasets')).rejects.toMatchObject({ status: 401 });
    stop();

    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('does not treat a different 401 (an expired Power BI session) as a wrong access code', async () => {
    apiClient.defaults.adapter = answer(401, { detail: 'This PowerPilot session has expired.' }) as AxiosRequestConfig['adapter'];
    const refused = vi.fn();
    const stop = onAccessRefused(refused);

    await expect(apiClient.get('/api/v1/powerbi-live/status')).rejects.toMatchObject({ status: 401 });
    stop();

    expect(refused).not.toHaveBeenCalled();
  });
});
