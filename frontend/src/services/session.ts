/**
 * What this browser tells the server about itself: an access code (when the server asks for one) and an owner id (when the server keeps each person's
 * datasets apart). Both are optional on the server's side: on a person's own machine neither is asked for and no header is added.
 *
 * The owner id is made once and kept in this browser. It separates testers who share a server; it is not a login.
 */
export const ACCESS_HEADER = 'X-PowerPilot-Access';
export const OWNER_HEADER = 'X-PowerPilot-Owner';

const OWNER_KEY = 'powerpilot-owner';
const ACCESS_KEY = 'powerpilot-access';

export interface ServerFlags {
  accessRequired: boolean;
  ownerRequired: boolean;
}

let flags: ServerFlags = { accessRequired: false, ownerRequired: false };
let ownerInMemory: string | null = null; // the fallback when the browser will not store anything
const refusedListeners = new Set<() => void>();

export function setServerFlags(next: ServerFlags): void {
  flags = next;
}

export function getServerFlags(): ServerFlags {
  return flags;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private window or blocked storage: the value lives for this page only */
  }
}

function newOwnerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined') crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** This browser's owner id, made on first use. */
export function getOwnerId(): string {
  const stored = read(OWNER_KEY);
  if (stored) return stored;
  ownerInMemory = ownerInMemory ?? newOwnerId();
  write(OWNER_KEY, ownerInMemory);
  return ownerInMemory;
}

export function getAccessCode(): string | null {
  return read(ACCESS_KEY);
}

export function setAccessCode(code: string): void {
  write(ACCESS_KEY, code);
}

export function clearAccessCode(): void {
  try {
    localStorage.removeItem(ACCESS_KEY);
  } catch {
    /* nothing stored */
  }
}

/** The headers every request to the server carries. */
export function sessionHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const code = getAccessCode();
  if (code) headers[ACCESS_HEADER] = code;
  if (flags.ownerRequired) headers[OWNER_HEADER] = getOwnerId();
  return headers;
}

/** The access gate listens here, so any request that the server refuses for a wrong code sends the person back to the code screen. */
export function onAccessRefused(listener: () => void): () => void {
  refusedListeners.add(listener);
  return () => {
    refusedListeners.delete(listener);
  };
}

export function notifyAccessRefused(): void {
  refusedListeners.forEach((listener) => listener());
}
