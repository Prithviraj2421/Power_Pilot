import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { apiClient } from '../../api/apiClient';
import { getAccessCode, setAccessCode, setServerFlags } from '../../services/session';
import { AccessGate } from './AccessGate';

const CODE = 'the-code';

/** A server that wants a code (or not): answers /status, and /check by comparing the code it was sent. */
function server(accessRequired: boolean) {
  apiClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
    const reply = (status: number, data: unknown) => {
      const response = { data, status, statusText: String(status), headers: {}, config };
      if (status >= 400) throw Object.assign(new Error('failed'), { isAxiosError: true, response, config });
      return response;
    };
    if (config.url?.endsWith('/access/status')) return reply(200, { access_required: accessRequired, owner_required: accessRequired });
    if (config.url?.endsWith('/access/check')) return config.headers.get('X-PowerPilot-Access') === CODE ? reply(200, { ok: true }) : reply(401, { detail: 'That access code is not right.' });
    return reply(404, {});
  }) as AxiosRequestConfig['adapter'];
}

describe('AccessGate', () => {
  const original = apiClient.defaults.adapter;
  beforeEach(() => {
    localStorage.clear();
    setServerFlags({ accessRequired: false, ownerRequired: false });
  });
  afterEach(() => {
    apiClient.defaults.adapter = original;
    localStorage.clear();
  });

  it('shows the app straight away when the server wants no code', async () => {
    server(false);
    render(<AccessGate><p>the app</p></AccessGate>);

    expect(await screen.findByText('the app')).toBeInTheDocument();
  });

  it('asks for the code when the server wants one, and lets in a right one and remembers it', async () => {
    server(true);
    const user = userEvent.setup();
    render(<AccessGate><p>the app</p></AccessGate>);

    await user.type(await screen.findByLabelText(/access code/i), CODE);
    await user.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByText('the app')).toBeInTheDocument();
    expect(getAccessCode()).toBe(CODE);
  });

  it('says so, and does not remember it, when the code is wrong', async () => {
    server(true);
    const user = userEvent.setup();
    render(<AccessGate><p>the app</p></AccessGate>);

    await user.type(await screen.findByLabelText(/access code/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not right/i);
    expect(screen.queryByText('the app')).not.toBeInTheDocument();
    expect(getAccessCode()).toBeNull();
  });

  it('lets a returning visitor straight in when the code they stored is still right', async () => {
    server(true);
    setAccessCode(CODE);
    render(<AccessGate><p>the app</p></AccessGate>);

    expect(await screen.findByText('the app')).toBeInTheDocument();
  });

  it('asks again when the stored code has stopped working', async () => {
    server(true);
    setAccessCode('old-code');
    render(<AccessGate><p>the app</p></AccessGate>);

    expect(await screen.findByLabelText(/access code/i)).toBeInTheDocument();
    await waitFor(() => expect(getAccessCode()).toBeNull());
  });

  it('shows the app anyway when the server cannot be reached, so the usual error messages can explain', async () => {
    apiClient.defaults.adapter = (async () => {
      throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    }) as AxiosRequestConfig['adapter'];
    render(<AccessGate><p>the app</p></AccessGate>);

    expect(await screen.findByText('the app')).toBeInTheDocument();
  });
});
