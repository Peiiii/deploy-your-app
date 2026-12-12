import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { projectRepository } from '../workers/api/src/repositories/project.repository';
import { LIVE_SLUG_INDEX_SQL, occupiedSlugQuery } from '../workers/api/src/repositories/project-slug-budget';
import { features, invalidateFeatures, FEATURE_SNAPSHOT_SCHEMA } from '../workers/api/src/explore-recommendation/feature-snapshot';
const runtime = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'));
const { Miniflare } = runtime('miniflare');
const mf = new Miniflare({ modules: true, script: 'export default {fetch(){return new Response("ok")}}', d1Databases: { DB: 'hot-reads', OTHER: 'other-catalog' }, compatibilityDate: '2025-12-02' });
try {
  const db = await mf.getD1Database('DB');
  await projectRepository.getAllProjects(db);
  for (let offset = 0; offset < 1200; offset += 100) await db.batch(Array.from({ length: 100 }, (_, i) => db.prepare(`INSERT INTO projects(id,name,repo_url,last_deployed,status,slug,is_deleted) VALUES(?,?,'test','2026-12-12','Live',?,0)`).bind('p'+(offset+i),'Project '+i,'misc-'+(offset+i))));
  const slugs = ['todo','todo-1','todo-01','todo-2x','todo-abc','todo--1','todo-99999','todo-999999','todo-2-extra','custom'];
  for (const [i,slug] of slugs.entries()) await db.prepare(`INSERT INTO projects(id,name,repo_url,last_deployed,status,slug,is_deleted) VALUES(?,?,'test','2026-12-12','Live',?,?)`).bind('s'+i,slug,slug,i===1 ? null : 0).run();
  const oldSql = `SELECT DISTINCT slug FROM projects WHERE (slug=? OR slug=? OR (substr(slug,1,?)=? AND substr(slug,?,1) BETWEEN '0' AND '9' AND length(slug)<=?)) AND (is_deleted=0 OR is_deleted IS NULL) AND (? IS NULL OR id<>?)`;
  for (const exclude of [undefined,'s2']) {
    const expected = await db.prepare(oldSql).bind('custom','todo',5,'todo-',6,10,exclude??null,exclude??null).all<{slug:string}>();
    const query=occupiedSlugQuery('todo','custom',exclude);
    const actual=await db.prepare(query.sql).bind(...query.params).all<{slug:string}>();
    assert.deepEqual(actual.results.map(r=>r.slug).sort(),expected.results.map(r=>r.slug).sort());
    assert.ok(actual.meta.rows_read<30,JSON.stringify(actual.meta));
    assert.deepEqual([...await projectRepository.getOccupiedSlugs(db,'todo',exclude,'custom')].sort(),expected.results.map(r=>r.slug).sort());
  }
  const absent=occupiedSlugQuery('absent','absent');
  const empty=await db.prepare(absent.sql).bind(...absent.params).all();assert.ok(empty.meta.rows_read<5);
  const plan=await db.prepare('EXPLAIN QUERY PLAN '+absent.sql).bind(...absent.params).all<{detail:string}>();
  assert.ok(plan.results.some(r=>r.detail.includes('SEARCH')&&r.detail.includes('idx_projects_live_slug')));assert.ok(!plan.results.some(r=>r.detail.includes('SCAN projects')));
  await db.exec('CREATE TABLE explore_rec_features(project_id TEXT PRIMARY KEY,revision TEXT NOT NULL,model TEXT NOT NULL,content TEXT NOT NULL,vector TEXT,retry_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)');
  for (let offset=0;offset<1500;offset+=100) await db.batch(Array.from({length:100},(_,i)=>db.prepare('INSERT INTO explore_rec_features VALUES(?,?,?,?,?,?,?)').bind('f'+(offset+i),'r1','model','Public text',i%2?'vector':null,0,1)));
  const original=await db.prepare('SELECT * FROM explore_rec_features LIMIT 1500').all();
  assert.deepEqual(await features(db,'shared-profile'),original.results,'the full original feature universe and row values are preserved');
  const parts=await db.prepare('SELECT COUNT(*) AS n, MAX(length(payload)) AS bytes FROM explore_rec_feature_snapshot').first<{n:number;bytes:number}>();assert.equal(parts.n,24);assert.ok(parts.bytes<2_000_000);
  let rows=0,sourceReads=0,partLoads=0;
  const wrap=(statement:D1PreparedStatement,sql:string):D1PreparedStatement=>new Proxy(statement,{get(target,key){
    if(key==='__raw')return target;
    if(key==='__sql')return sql;
    if(key==='bind')return(...values:unknown[])=>wrap(target.bind(...values),sql);
    if(key==='first')return async(column?:string)=>{const result=await target.all();rows+=result.meta.rows_read;return column ? result.results[0]?.[column] : result.results[0]??null;};
    if(key==='all')return async()=>{const result=await target.all();rows+=result.meta.rows_read;if(sql.includes('FROM explore_rec_features'))sourceReads++;if(sql.includes('SELECT s.payload'))partLoads++;return result;};
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
  }});
  const tracked=new Proxy(db,{get(target,key){if(key==='prepare')return(sql:string)=>wrap(target.prepare(sql),sql);if(key==='batch')return async(statements:(D1PreparedStatement & {__raw:D1PreparedStatement;__sql:string})[])=>{const results=await target.batch(statements.map(s=>s.__raw));results.forEach((r,i)=>{rows+=r.meta.rows_read;if(statements[i].__sql.includes('FROM explore_rec_features'))sourceReads++;});return results;};const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
  for(let i=0;i<10;i++){invalidateFeatures();assert.equal((await features(tracked,'shared-profile')).length,1500);}
  const measuredColdRows=rows;
  assert.equal(sourceReads,0,'cold memory repeatedly uses persisted parts, not all feature rows');assert.ok(rows<400,'ten cold reads stay below 400 rows instead of 15000');
  invalidateFeatures();const loadsBefore=partLoads;
  await Promise.all(Array.from({length:10},()=>features(tracked,'shared-profile')));assert.equal(partLoads-loadsBefore,1,'concurrent cold callers share one persisted read');
  await db.prepare("UPDATE explore_rec_features SET vector='fresh',retry_at=123 WHERE project_id='f0'").run();
  const beforeBuilds=sourceReads;
  const [changed]=await Promise.all(Array.from({length:10},()=>features(tracked,'shared-profile')));assert.equal(sourceReads-beforeBuilds,1,'concurrent readers rebuild the invalidated snapshot only once');assert.equal(changed[0].vector,'fresh');assert.equal(changed[0].retry_at,123,'another isolate mutation invalidates warm memory immediately');
  await db.prepare("DELETE FROM explore_rec_features WHERE project_id='f0'").run();assert.equal((await features(db,'shared-profile')).length,1499);
  const other=await mf.getD1Database('OTHER');await other.exec('CREATE TABLE explore_rec_features(project_id TEXT PRIMARY KEY,revision TEXT NOT NULL,model TEXT NOT NULL,content TEXT NOT NULL,vector TEXT,retry_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)');
  assert.deepEqual(await features(other,'shared-profile'),[],'same caller key cannot share data across databases');
  await other.prepare("INSERT INTO explore_rec_features VALUES('other','r','model','Other data',NULL,0,1)").run();assert.equal((await features(other,'shared-profile'))[0].project_id,'other');
  assert.equal(readFileSync('workers/api/migrations/0012_hot_read_budget.sql','utf8'),[LIVE_SLUG_INDEX_SQL,...FEATURE_SNAPSHOT_SCHEMA].join(';\n\n')+';\n');
  console.log(JSON.stringify({passed:true,unrelatedSlugs:1200,emptySlugRows:empty.meta.rows_read,features:1500,persistedParts:parts.n,coldReads:10,coldRowsRead:measuredColdRows,wholeFeatureReloadsDuringColdReuse:0,rebuildsAfterMutation:sourceReads,invalidation:'update/delete/insert, empty catalogs and separate DB epochs'}));
} finally {await mf.dispose();}
