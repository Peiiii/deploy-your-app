import type { Feature } from './ranking';

export const FEATURE_SNAPSHOT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS explore_rec_feature_generation (
    id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER NOT NULL, epoch TEXT NOT NULL
  )`,
  `INSERT OR IGNORE INTO explore_rec_feature_generation VALUES(1,0,lower(hex(randomblob(16))))`,
  `CREATE TABLE IF NOT EXISTS explore_rec_feature_snapshot (
    part INTEGER PRIMARY KEY, generation INTEGER NOT NULL, payload TEXT NOT NULL
  )`,
  ...['INSERT', 'UPDATE', 'DELETE'].map(event => `CREATE TRIGGER IF NOT EXISTS explore_rec_feature_snapshot_${event.toLowerCase()}
    AFTER ${event} ON explore_rec_features BEGIN
      UPDATE explore_rec_feature_generation SET generation=generation+1 WHERE id=1;
      DELETE FROM explore_rec_feature_snapshot;
    END`),
];
const schemas = new WeakMap<D1Database, Promise<unknown>>();
type Revision = { generation: number; epoch: string };
type Snapshot = Revision & { db: D1Database | string; until: number; items: Feature[] };
let cached: Snapshot | undefined;
let pending: { db: D1Database | string; revision: Revision; value: Promise<Snapshot> } | undefined;

function same(a: Revision, b: Revision) { return a.generation === b.generation && a.epoch === b.epoch; }
export function invalidateFeatures() { cached = undefined; pending = undefined; }

export async function features(db: D1Database, cacheKey: D1Database | string = db): Promise<Feature[]> {
  if (!schemas.has(db)) {
    const schema = db.batch(FEATURE_SNAPSHOT_SCHEMA.map(sql => db.prepare(sql)));
    schemas.set(db, schema);
    schema.catch(() => { if (schemas.get(db) === schema) schemas.delete(db); });
  }
  await schemas.get(db);
  const revision = await db.prepare('SELECT generation,epoch FROM explore_rec_feature_generation WHERE id=1').first<Revision>();
  if (cached?.db === cacheKey && same(cached, revision) && cached.until > Date.now()) return cached.items;
  if (pending?.db === cacheKey && same(pending.revision, revision)) return (await pending.value).items;
  const value = load(db, cacheKey);
  const mine = { db: cacheKey, revision, value }; pending = mine;
  try { const result = await value; if (pending === mine) cached = result; return result.items; }
  finally { if (pending === mine) pending = undefined; }
}

async function load(db: D1Database, cacheKey: D1Database | string): Promise<Snapshot> {
  const read = `SELECT s.payload,g.generation,g.epoch FROM explore_rec_feature_snapshot s
    JOIN explore_rec_feature_generation g ON g.id=1 AND s.generation=g.generation ORDER BY s.part`;
  let result = await db.prepare(read).all<{ payload: string } & Revision>();
  if (!result.results.length) {
    // Preserve the original 1500-feature universe. Small JSON parts stay below
    // D1's row size limit; cold Workers read at most 24 parts rather than 1500 rows.
    const batch = await db.batch<{ payload: string } & Revision>([
      db.prepare('DELETE FROM explore_rec_feature_snapshot'),
      db.prepare(`INSERT INTO explore_rec_feature_snapshot(part,generation,payload)
        SELECT (n-1)/64,(SELECT generation FROM explore_rec_feature_generation WHERE id=1),
          json_group_array(json_object('project_id',project_id,'revision',revision,'model',model,
            'content',content,'vector',vector,'retry_at',retry_at,'updated_at',updated_at))
        FROM (SELECT row_number() OVER (ORDER BY rowid) AS n,* FROM explore_rec_features LIMIT 1500)
        GROUP BY (n-1)/64`),
      db.prepare(`INSERT INTO explore_rec_feature_snapshot(part,generation,payload)
        SELECT 0,generation,'[]' FROM explore_rec_feature_generation WHERE id=1
          AND NOT EXISTS(SELECT 1 FROM explore_rec_feature_snapshot)`),
      db.prepare(read),
    ]);
    result = batch[3];
  }
  const first = result.results[0];
  return { db: cacheKey, generation: first.generation, epoch: first.epoch, until: Date.now() + 900_000,
    items: result.results.flatMap(row => JSON.parse(row.payload) as Feature[]) };
}
