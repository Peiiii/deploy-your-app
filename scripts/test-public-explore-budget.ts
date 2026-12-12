import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { projectRepository } from '../workers/api/src/repositories/project.repository';
import { PUBLIC_EXPLORE_AGGREGATE_SCHEMA, publicExploreAggregate } from '../workers/api/src/repositories/public-explore-aggregates';

const runtime = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'));
const { Miniflare } = runtime('miniflare');
const mf = new Miniflare({ modules: true, script: 'export default {fetch(){return new Response("ok")}}', d1Databases: { DB: 'explore-budget' }, compatibilityDate: '2025-12-02' });
try {
  const db = await mf.getD1Database('DB');
  await projectRepository.getAllProjects(db);
  assert.equal(readFileSync('workers/api/migrations/0011_public_explore_aggregates.sql', 'utf8'), PUBLIC_EXPLORE_AGGREGATE_SCHEMA.join(';\n\n') + ';\n');
  for (let offset = 0; offset < 1200; offset += 100) await db.batch(Array.from({ length: 100 }, (_, i) => {
    const n = offset + i;
    return db.prepare(`INSERT INTO projects(id,name,repo_url,last_deployed,status,url,is_public,is_deleted,app_language)
      VALUES(?,?,?,'2026-12-12T01:00:00Z','Live',?,1,0,?)`).bind(String(n), 'App ' + n, 'test', 'https://app.test/' + n, JSON.stringify({ languages: [n % 2 ? 'en' : 'zh'] }));
  }));
  let aggregateBuilds = 0, aggregateRows = 0, cacheReads = 0;
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => new Proxy(statement, { get(target, key) {
    if (key === '__raw') return target;
    if (key === '__sql') return sql;
    if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values), sql);
    if (key === 'first') return async (...args: []) => { if (sql.startsWith('SELECT payload FROM public_explore_aggregates')) cacheReads++; return target.first(...args); };
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value;
  } });
  const tracked = new Proxy(db, { get(target, key) {
    if (key === 'prepare') return (sql: string) => wrap(target.prepare(sql), sql);
    if (key === 'batch') return async (statements: (D1PreparedStatement & { __raw: D1PreparedStatement; __sql: string })[]) => {
      const results = await target.batch(statements.map(s => s.__raw));
      statements.forEach((s, i) => { if (s.__sql.startsWith('INSERT INTO public_explore_aggregates')) { aggregateBuilds++; aggregateRows += results[i].meta.rows_read; } });
      return results;
    };
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value;
  } });
  const options = { sort: 'recent' as const, limit: 12, offset: 0, fromDateInclusive: '2026-12-06' };
  const first = await projectRepository.queryExplorePage(tracked, options);
  assert.equal(first.total, 1200); assert.deepEqual(first.availableLanguages, ['en', 'zh']); assert.equal(first.items.length, 12);
  const coldBuilds = aggregateBuilds;
  for (let i = 0; i < 20; i++) {
    const page = await projectRepository.queryExplorePage(tracked, { ...options, offset: (i % 3) * 12 });
    assert.equal(page.total, 1200); assert.equal(page.items.length, 12);
  }
  assert.equal(aggregateBuilds, coldBuilds, 'page navigation never repeats full-catalog aggregates');
  const english = await projectRepository.queryExplorePage(tracked, { ...options, languages: ['en'] });
  assert.equal(english.total, 600); assert.deepEqual(english.availableLanguages, ['en', 'zh']);
  assert.equal(aggregateBuilds, coldBuilds + 1, 'language-filtered count is separate, language directory is shared');
  await db.prepare("UPDATE projects SET is_public=0 WHERE id='1'").run();
  const hidden = await projectRepository.queryExplorePage(tracked, { ...options, languages: ['en'] });
  assert.equal(hidden.total, 599); assert.ok(!hidden.items.some(p => p.id === '1'));
  await db.prepare("UPDATE projects SET app_language=? WHERE id='3'").bind(JSON.stringify({ languages: ['fr'] })).run();
  assert.deepEqual((await projectRepository.queryExplorePage(tracked, options)).availableLanguages, ['en', 'fr', 'zh']);
  const beforeReorder = aggregateBuilds;
  await db.prepare("UPDATE projects SET last_deployed='2026-12-13T01:00:00Z' WHERE id='1199'").run();
  assert.equal((await projectRepository.queryExplorePage(tracked, options)).items[0].id, '1199', 'project rows are always fresh');
  assert.equal(aggregateBuilds, beforeReorder, 'irrelevant deployment timestamp does not invalidate aggregates');
  await db.prepare("DELETE FROM projects WHERE id='3'").run();
  assert.deepEqual((await projectRepository.queryExplorePage(tracked, options)).availableLanguages, ['en', 'zh']);
  const ttlSql = `SELECT json_object('total',COUNT(*)) AS payload FROM projects WHERE is_public=1`;
  await publicExploreAggregate(tracked, ttlSql, [], 0); const beforeExpiry = aggregateBuilds;
  await publicExploreAggregate(tracked, ttlSql, [], 299_999); assert.equal(aggregateBuilds, beforeExpiry);
  await publicExploreAggregate(tracked, ttlSql, [], 300_001); assert.equal(aggregateBuilds, beforeExpiry + 1);
  for (let i = 0; i < 140; i++) assert.deepEqual(await publicExploreAggregate(tracked, `SELECT json_object('value',?) AS payload`, [i]), { value: i });
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM public_explore_aggregates').first<{ n: number }>())!.n, 128);
  console.log(JSON.stringify({ passed: true, catalogSize: 1200, repeatedPages: 20, repeatedAggregateBuilds: 0, cacheReads, aggregateBuilds, aggregateRows, mutationInvalidation: 'public visibility, language and delete', freshProjectRows: true, ttlAndCapacity: true }));
} finally { await mf.dispose(); }
