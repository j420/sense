/** Minimal key/value contract satisfied by localStorage, with an in-memory fallback for private mode. */
export interface KeyStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage when writable; otherwise a memory map so personalization degrades instead of throwing. */
export function createStorage(): KeyStore {
  try {
    const probe = "__sense_probe__";
    globalThis.localStorage.setItem(probe, "1");
    globalThis.localStorage.removeItem(probe);
    return globalThis.localStorage;
  } catch {
    const map = new Map<string, string>();
    return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); } };
  }
}
