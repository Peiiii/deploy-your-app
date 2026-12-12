const READY_TTL_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'gemigo.thumbnail-readiness.v2';
const MAX_READY_URLS = 512;
type ReadinessStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** A successful readiness check lasts as long as the image's browser cache. Pending images still poll. */
export const createThumbnailReadinessChecker = (options: {
  fetch?: typeof fetch;
  now?: () => number;
  storage?: () => ReadinessStorage | undefined;
} = {}) => {
  const ready = new Map<string, number>();
  const pending = new Map<string, Promise<number>>();
  const now = options.now ?? Date.now;
  const storage = options.storage ?? (() => typeof window === 'undefined' ? undefined : window.sessionStorage);
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    try {
      const entries: unknown = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? '[]');
      if (!Array.isArray(entries)) return;
      for (const entry of entries.slice(-MAX_READY_URLS)) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number' && entry[1] > now()) {
          ready.set(entry[0], entry[1]);
        }
      }
    } catch { /* Storage access is optional, including private-browser restrictions. */ }
  };
  return (url: string): Promise<number> => {
    restore();
    if ((ready.get(url) ?? 0) > now()) return Promise.resolve(200);
    const existing = pending.get(url);
    if (existing) return existing;
    const request = (options.fetch ?? fetch)(url, { method: 'HEAD', cache: 'no-store' }).then(response => {
      if (response.status === 200) {
        for (const [key, until] of ready) if (until <= now()) ready.delete(key);
        ready.delete(url);
        if (ready.size >= MAX_READY_URLS) ready.delete(ready.keys().next().value!);
        const maxAge = response.headers.get('cache-control')?.match(/(?:^|,)\s*max-age=(\d+)/i)?.[1];
        const ttl = maxAge === undefined ? 60_000 : Math.min(READY_TTL_MS, Number(maxAge) * 1000);
        ready.set(url, now() + ttl);
        try { storage()?.setItem(STORAGE_KEY, JSON.stringify([...ready])); } catch { /* Keep the in-memory result. */ }
      }
      return response.status;
    }).finally(() => { pending.delete(url); });
    pending.set(url, request);
    return request;
  };
};

export const checkThumbnailReadiness = createThumbnailReadinessChecker();
