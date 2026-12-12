/** Resumable, online-safe backfill. Credentials are environment-only; no login flow. */
import { pathToFileURL } from 'node:url';
import { PUBLIC_CANDIDATE_FIELDS, PUBLIC_CANDIDATE_ELIGIBLE, PUBLIC_CANDIDATE_READY_SQL, publicCandidateBackfillBatch, type CandidateSource } from '../workers/api/src/repositories/public-explore-candidates';
interface Query { sql: string; params?: unknown[] }
interface Result { success: boolean; results: Record<string, unknown>[]; meta: { rows_read: number; rows_written: number } }
export async function backfillPublicCandidates(query: (statements: Query[]) => Promise<Result[]>, apply: boolean) {
  let after = '', projects = 0, rowsRead = 0, rowsWritten = 0;
  const run = async (q: Query[]) => {
    const result = await query(q);
    if (result.length !== q.length || result.some(r => !r.success)) throw new Error('Incomplete D1 response');
    for (const r of result) { rowsRead += r.meta.rows_read; rowsWritten += r.meta.rows_written; }
    return result;
  };
  for (;;) {
    const [page] = await run([{ sql: `SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects p INDEXED BY sqlite_autoindex_projects_1
      WHERE ${PUBLIC_CANDIDATE_ELIGIBLE} AND id>? AND NOT EXISTS(
        SELECT 1 FROM public_explore_candidate_rows r WHERE r.project_id=p.id) ORDER BY id LIMIT 50`, params: [after] }]);
    const sources = page.results as CandidateSource[];
    if (!sources.length) break;
    projects += sources.length;
    if (apply) for (let i = 0; i < sources.length;) {
      let end = sources.length, statement: Query;
      for (;;) {
        try { statement = publicCandidateBackfillBatch(sources.slice(i,end)); break; }
        catch (error) { if (!(error instanceof RangeError) || end-i===1) throw error; end=i+Math.ceil((end-i)/2); }
      }
      await run([statement]); i=end;
    }
    after = sources[sources.length - 1].id;
    console.log(JSON.stringify({ event: 'backfill', apply, projects, rowsRead, rowsWritten }));
  }
  let ready = false;
  if (apply) {
    const [result] = await run([{ sql: PUBLIC_CANDIDATE_READY_SQL }]);
    ready = result.results.some(r => r.version === 1);
    if (!ready) throw new Error('Concurrent missing source rows remain; rerun the idempotent backfill');
  }
  return { apply, projects, rowsRead, rowsWritten, ready };
}
async function main() {
  const args = process.argv.slice(2);
  if (args.some(a => a !== '--apply')) throw new Error('Usage: backfill-public-explore-candidates.ts [--apply]');
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const database = process.env.CLOUDFLARE_D1_DATABASE_ID;
  if (!token || !account || !database) throw new Error('Missing Cloudflare credential/account/database environment');
  const result = await backfillPublicCandidates(async queries => {
    if (queries.length !== 1) throw new Error('REST D1 expects one query object per request');
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/d1/database/${encodeURIComponent(database)}/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(queries[0]), signal: AbortSignal.timeout(45_000),
    });
    const data = await response.json() as { success?: boolean; result?: Result[]; errors?: { code?: number }[] };
    if (!response.ok || !data.success || !Array.isArray(data.result)) throw new Error(`D1 request rejected: HTTP ${response.status}, codes=${data.errors?.map(e => e.code).join(',') ?? 'unknown'}`);
    return data.result;
  }, args.includes('--apply'));
  console.log(JSON.stringify({ event: 'complete', ...result }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(String(error)); process.exitCode = 1; });
