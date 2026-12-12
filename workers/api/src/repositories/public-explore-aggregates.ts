/** Only public Explore totals and language names; never projects or authorization. */
export const PUBLIC_EXPLORE_AGGREGATE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS public_explore_aggregates (
    cache_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, payload TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_insert AFTER INSERT ON projects
    BEGIN DELETE FROM public_explore_aggregates; END`,
  `CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_delete AFTER DELETE ON projects
    BEGIN DELETE FROM public_explore_aggregates; END`,
  `CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_update
    AFTER UPDATE OF is_public,is_deleted,status,url,app_language,category,tags,is_extension_supported,name,description ON projects
    WHEN OLD.is_public IS NOT NEW.is_public OR OLD.is_deleted IS NOT NEW.is_deleted
      OR OLD.status IS NOT NEW.status OR OLD.url IS NOT NEW.url
      OR OLD.app_language IS NOT NEW.app_language OR OLD.category IS NOT NEW.category
      OR OLD.tags IS NOT NEW.tags OR OLD.is_extension_supported IS NOT NEW.is_extension_supported
      OR OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description
    BEGIN DELETE FROM public_explore_aggregates; END`,
];

export async function publicExploreAggregate<T>(
  db: D1Database, selectPayload: string, params: unknown[], now = Date.now(),
): Promise<T> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([selectPayload, params])));
  const key = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  const cached = await db.prepare(`SELECT payload FROM public_explore_aggregates
    WHERE cache_key=? AND expires_at>?`).bind(key, now).first<{ payload: string }>();
  if (cached) return JSON.parse(cached.payload) as T;
  // Aggregate and store within one SQL statement: a concurrent project change
  // cannot insert an already-stale result after its invalidation trigger ran.
  const results = await db.batch<{ payload: string }>([
    db.prepare(`INSERT INTO public_explore_aggregates(cache_key,expires_at,payload)
      SELECT ?,?,aggregate.payload FROM (${selectPayload}) AS aggregate WHERE 1
      ON CONFLICT(cache_key) DO UPDATE SET expires_at=excluded.expires_at,payload=excluded.payload
      RETURNING payload`).bind(key, now + 300_000, ...params),
    db.prepare(`DELETE FROM public_explore_aggregates WHERE cache_key IN (
      SELECT cache_key FROM public_explore_aggregates ORDER BY expires_at DESC,cache_key DESC LIMIT -1 OFFSET 128
    )`),
  ]);
  return JSON.parse(results[0].results[0].payload) as T;
}
