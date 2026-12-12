import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { backfillPublicCandidates } from './backfill-public-explore-candidates';
import { projectRepository } from '../workers/api/src/repositories/project.repository';
import { PUBLIC_CANDIDATE_SCHEMA, PUBLIC_CANDIDATE_READY_SQL, PUBLIC_CANDIDATE_FIELDS, publicCandidateBackfill, publicCandidateTokens, type CandidateSource } from '../workers/api/src/repositories/public-explore-candidates';
const runtime=createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'));
const {Miniflare}=runtime('miniflare');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:{DB:'candidate-index'},compatibilityDate:'2025-12-02'});
try {
 const db=await mf.getD1Database('DB');
 await projectRepository.getAllProjects(db);
 const options={sort:'recent' as const,limit:2000,offset:0,fromDateInclusive:'2026-12-06'};
 const special=['中文游戏', 'A_%游戏', 'ÉCOLE', 'emoji 🐱游戏', 'null\0hidden', 'a'.repeat(4200)];
 for(let offset=0;offset<1500;offset+=50)await db.batch(Array.from({length:50},(_,i)=>{
  const n=offset+i;
  return db.prepare(`INSERT INTO projects(id,name,description,category,tags,app_language,is_extension_supported,repo_url,last_deployed,status,url,is_public,is_deleted)
   VALUES(?,?,?,?,?,?,?,'test','2026-12-12T00:00:00Z','Live','https://example.test',?,?)`).bind(String(n),special[n]??'ordinary app '+n,n%25===0?'中文学习 游戏 music':null,
   ['Games','Education','Creative','Future',null][n%5],n%3===0?'["GAME"]':'["music"]',n%7===0?null:JSON.stringify({languages:n%11===0?[]:[n%2===0?'zh':n%13===0?'zxx':'en']}),n%2,n%31===0?0:1,n%17===0?null:0);
 }));
 const queries=[{}, {search:'游戏'}, {search:'中文'}, {search:'app 14'}, {search:'%游戏'}, {search:'A_%'}, {search:'ÉCOLE'}, {search:'🐱'}, {search:'x\0游戏'}, {search:'_'}, {category:'Games'}, {category:'Other'}, {category:'Education',languages:['zh']}, {languages:['und']}, {languages:['en']}, {languages:['zxx']}, {languages:[]}, {search:'music',tag:'MUSIC'}, {isExtensionSupported:false}, {search:'游戏',category:'Games',languages:['en','und']}];
 const before=[];for(const q of queries)before.push(await projectRepository.queryExplorePage(db,{...options,...q}));
 const prefixCases=[{search:'app'},{category:'Games'},{category:'Other'},{languages:['zh']}];
 const prefixBefore=[];for(const q of prefixCases)for(const offset of [0,12,500])prefixBefore.push(await projectRepository.queryExplorePage(db,{...options,...q,limit:12,offset}));
 const popularBefore=[];for(const q of queries.slice(0,8))popularBefore.push(await projectRepository.queryExplorePage(db,{...options,...q,sort:'popularity',limit:12,offset:12}));
 assert.equal(readFileSync('workers/api/migrations/0013_public_explore_candidates.sql','utf8'),PUBLIC_CANDIDATE_SCHEMA.join(';\n\n')+';\n');
 await db.batch(PUBLIC_CANDIDATE_SCHEMA.map(sql=>db.prepare(sql)));
 assert.equal((await db.prepare(PUBLIC_CANDIDATE_READY_SQL).all()).results.length,0,'cannot mark incomplete index ready');
 const sources=(await db.prepare(`SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects WHERE is_public=1`).all()).results as CandidateSource[];
 const dry = await backfillPublicCandidates(async queries => db.batch(queries.map(q => db.prepare(q.sql).bind(...(q.params??[])))),false);
 assert.equal(dry.projects,sources.length);assert.equal(dry.rowsWritten,0);
 const backfill=await backfillPublicCandidates(async queries => db.batch(queries.map(q => db.prepare(q.sql).bind(...(q.params??[])))),true);
 const backfillWrites=backfill.rowsWritten,backfillReads=backfill.rowsRead;
 assert.equal(backfill.projects,sources.length);assert.equal(backfill.ready,true);
 const repeated=await backfillPublicCandidates(async queries => db.batch(queries.map(q => db.prepare(q.sql).bind(...(q.params??[])))),true);
 assert.equal(repeated.projects,0,'resume is idempotent');
 assert.equal((await db.prepare(PUBLIC_CANDIDATE_READY_SQL).all()).results.length,1);
 const signature=(r:Awaited<ReturnType<typeof projectRepository.queryExplorePage>>)=>({ids:r.items.map(p=>p.id),total:r.total,languages:r.availableLanguages,engagement:r.engagement});
 for(let i=0;i<queries.length;i++)assert.deepEqual(signature(await projectRepository.queryExplorePage(db,{...options,...queries[i]})),signature(before[i]),JSON.stringify(queries[i]));
 let prefixIndex=0;for(const q of prefixCases)for(const offset of [0,12,500])assert.deepEqual(signature(await projectRepository.queryExplorePage(db,{...options,...q,limit:12,offset})),signature(prefixBefore[prefixIndex++]),'prefix '+JSON.stringify({q,offset}));
 for(let i=0;i<8;i++)assert.deepEqual(signature(await projectRepository.queryExplorePage(db,{...options,...queries[i],sort:'popularity',limit:12,offset:12})),signature(popularBefore[i]),'popularity '+JSON.stringify(queries[i]));
 // Trigger and offline generator must agree, including edge metadata and Unicode.
 for(const id of ['0','1','2','3','4','5','33','34','35','36']){
  await db.prepare('UPDATE projects SET is_public=1 WHERE id=?').bind(id).run();
  await db.prepare("UPDATE projects SET description=COALESCE(description,'')||' change' WHERE id=?").bind(id).run();
  const s=await db.prepare(`SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects WHERE id=?`).bind(id).first() as CandidateSource;
  const row=await db.prepare('SELECT tokens FROM public_explore_candidate_rows WHERE project_id=?').bind(id).first<{tokens:string}>();
  assert.deepEqual(new Set(row!.tokens.split(/\s+/).filter(Boolean)),new Set(publicCandidateTokens(s).split(/\s+/).filter(Boolean)),id);
 }
 await db.prepare("UPDATE projects SET description=? WHERE id='3'").bind('x'.repeat(3900)).run();
 const longSource=await db.prepare(`SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects WHERE id='3'`).first() as CandidateSource;
 const longRow=await db.prepare("SELECT tokens FROM public_explore_candidate_rows WHERE project_id='3'").first<{tokens:string}>();
 assert.deepEqual(new Set(longRow!.tokens.split(/\s+/).filter(Boolean)),new Set(publicCandidateTokens(longSource).split(/\s+/).filter(Boolean)),'long normal source');
 for(const lang of ['{"languages":[]}','{"languages":null}','{}','null','{"languages":["EN","zxx"]}','{"languages":3}','{"languages":[3]}','invalid']){
  await db.prepare('UPDATE projects SET app_language=? WHERE id=\'1\'').bind(lang).run();
  const s=await db.prepare(`SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects WHERE id='1'`).first() as CandidateSource;
  const row=await db.prepare("SELECT tokens FROM public_explore_candidate_rows WHERE project_id='1'").first<{tokens:string}>();
  assert.deepEqual(new Set(row!.tokens.split(/\s+/).filter(Boolean)),new Set(publicCandidateTokens(s).split(/\s+/).filter(Boolean)),lang);
 }
 await db.prepare("UPDATE projects SET app_language='{}' WHERE id='1'").run();
 await db.prepare("INSERT INTO projects(id,name,repo_url,last_deployed,status,url,is_public,is_deleted,app_language) VALUES('insert-test','新增游戏','test','2026-12-14','Live','https://example.test',1,0,'{}')").run();
 assert.ok((await projectRepository.queryExplorePage(db,{...options,search:'新增'})).items.some(p=>p.id==='insert-test'));
 await db.prepare("UPDATE projects SET last_deployed='2026-12-15' WHERE id='3'").run();
 assert.equal((await projectRepository.queryExplorePage(db,{...options,search:'游戏'})).items[0].id,'3','indexed sorting stays fresh');
 await db.prepare("INSERT INTO project_daily_stats(slug,date,human_views) VALUES('3','2026-12-12',100)").run();
 await db.prepare("INSERT INTO project_favorites(project_id,user_id,created_at) VALUES('25','test-user','2026-12-12')").run();
 await db.prepare("INSERT INTO project_likes(project_id,user_id,created_at) VALUES('25','test-user','2026-12-12')").run();
 assert.equal((await projectRepository.queryExplorePage(db,{...options,search:'游戏',sort:'popularity'})).items[0].id,'3','live views determine indexed popularity');
 await db.prepare("DELETE FROM project_daily_stats WHERE slug='3'").run();
 const engaged=await projectRepository.queryExplorePage(db,{...options,search:'游戏',sort:'popularity'});
 assert.equal(engaged.items[0].id,'25');assert.deepEqual(engaged.engagement['25'],{likesCount:1,favoritesCount:1});
 await db.prepare("DELETE FROM project_favorites WHERE project_id='25'").run();
 await db.prepare("DELETE FROM project_likes WHERE project_id='25'").run();
 await projectRepository.queryExplorePage(db,{...options,limit:12,search:'app'});
 await db.prepare("UPDATE projects SET last_deployed='2099-12-15' WHERE id='25'").run();
 assert.equal((await projectRepository.queryExplorePage(db,{...options,limit:12,search:'app'})).items[0].id,'25','cached plan always executes fresh ordering');
 const stale=await db.prepare(`SELECT id,${PUBLIC_CANDIDATE_FIELDS.join(',')} FROM projects WHERE id='1'`).first() as CandidateSource;
 await db.prepare("UPDATE projects SET name='fresh 中文游戏' WHERE id='1'").run();
 const b=publicCandidateBackfill(stale);await db.prepare(b.sql).bind(...b.params).run();
 assert.ok((await projectRepository.queryExplorePage(db,{...options,search:'fresh 中文'})).items.some(p=>p.id==='1'),'backfill does not overwrite concurrent trigger');
 await db.prepare("UPDATE projects SET is_public=0 WHERE id='1'").run();
 assert.equal(await db.prepare("SELECT tokens FROM public_explore_candidate_rows WHERE project_id='1'").first(),null);
 assert.ok(!(await projectRepository.queryExplorePage(db,{...options,search:'fresh 中文'})).items.some(p=>p.id==='1'));
 await db.prepare("DELETE FROM projects WHERE id='2'").run();
 assert.equal(await db.prepare("SELECT tokens FROM public_explore_candidate_rows WHERE project_id='2'").first(),null);
 await db.prepare("INSERT INTO public_explore_candidate_fts(public_explore_candidate_fts,rank) VALUES('integrity-check',1)").run();
 const measured=[];
 for(const version of [0,1]){
  await db.prepare('UPDATE public_explore_candidate_meta SET version=?').bind(version).run();
  await db.prepare('DELETE FROM public_explore_aggregates').run();
  let rowsRead=0;
  const wrap=(s:D1PreparedStatement):D1PreparedStatement=>new Proxy(s,{get(t,k){if(k==='__raw')return t;if(k==='bind')return(...v:unknown[])=>wrap(t.bind(...v));if(k==='all')return async()=>{const r=await t.all();rowsRead+=r.meta.rows_read;return r};if(k==='first')return async(column?:string)=>{const r=await t.all<Record<string,unknown>>();rowsRead+=r.meta.rows_read;return r.results.length?(column?r.results[0][column]:r.results[0]):null};const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v}});
  const tracked=new Proxy(db,{get(t,k){if(k==='prepare')return(sql:string)=>wrap(t.prepare(sql));if(k==='batch')return async(st:(D1PreparedStatement&{__raw:D1PreparedStatement})[])=>{const r=await t.batch(st.map(s=>s.__raw));for(const a of r)rowsRead+=a.meta.rows_read;return r};const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v}});
  await projectRepository.queryExplorePage(tracked,{...options,limit:12,search:'中文游戏',category:'Games',languages:['zh']});
  const coldRowsRead=rowsRead;for(let i=0;i<20;i++)await projectRepository.queryExplorePage(tracked,{...options,limit:12,search:'中文游戏',category:'Games',languages:['zh']});
  measured.push({version,rowsRead:coldRowsRead,warmRowsRead:rowsRead-coldRowsRead});
 }
 assert.ok(measured[1].rowsRead<measured[0].rowsRead*0.6,JSON.stringify(measured));
 assert.ok(measured[1].warmRowsRead<measured[0].warmRowsRead*0.1,JSON.stringify(measured));
 assert.ok(backfillWrites<20000,'initial migration must fit remaining free write budget');
 console.log(JSON.stringify({passed:true,catalog:1500,queryParity:queries.length,triggerParity:true,backfillWrites,backfillReads,measured}));
}finally{await mf.dispose()}
