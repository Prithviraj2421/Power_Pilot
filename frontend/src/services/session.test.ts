import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCESS_HEADER,
  OWNER_HEADER,
  clearAccessCode,
  getAccessCode,
  getOwnerId,
  onAccessRefused,
  notifyAccessRefused,
  sessionHeaders,
  setAccessCode,
  setServerFlags,
} from './session';

describe('session', () => {
  beforeEach(() => {
    localStorage.clear();
    setServerFlags({ accessRequired: false, ownerRequired: false });
  });
  afterEach(() => localStorage.clear());

  it('makes an owner id once, keeps it, and it is the shape the server accepts', () => {
    const first = getOwnerId();

    expect(first).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(getOwnerId()).toBe(first);
    expect(localStorage.getItem('powerpilot-owner')).toBe(first);
  });

  it('sends no owner header to a server that does not keep owners apart, so a person on their own machine still sees their datasets', () => {
    expect(sessionHeaders()).toEqual({});
  });

  it('sends the owner id once the server asks for it', () => {
    setServerFlags({ accessRequired: false, ownerRequired: true });

    expect(sessionHeaders()).toEqual({ [OWNER_HEADER]: getOwnerId() });
  });

  it('sends the access code once one is stored, and stops when it is cleared', () => {
    setAccessCode('let-me-in');
    expect(getAccessCode()).toBe('let-me-in');
    expect(sessionHeaders()[ACCESS_HEADER]).toBe('let-me-in');

    clearAccessCode();
    expect(getAccessCode()).toBeNull();
    expect(sessionHeaders()[ACCESS_HEADER]).toBeUndefined();
  });

  it('still works when the browser will not store anything', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => getOwnerId()).not.toThrow();
    expect(getOwnerId()).toMatch(/^[A-Za-z0-9-]{16,64}$/); // the same id for the rest of this page's life
    blocked.mockRestore();
  });

  it('tells whoever is listening that the server refused the access code', () => {
    const heard = vi.fn();
    const stop = onAccessRefused(heard);

    notifyAccessRefused();
    stop();
    notifyAccessRefused();

    expect(heard).toHaveBeenCalledTimes(1);
  });
});
