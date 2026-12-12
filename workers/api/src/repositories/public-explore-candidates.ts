/** A conservative, transactionally maintained index. Original SQL remains authoritative. */
export const PUBLIC_CANDIDATE_FIELDS = ['name', 'description', 'category', 'tags', 'app_language', 'is_extension_supported', 'is_public', 'is_deleted', 'status', 'url'] as const;
export const PUBLIC_CANDIDATE_ELIGIBLE = "is_public=1 AND status='Live' AND (is_deleted=0 OR is_deleted IS NULL) AND url IS NOT NULL AND TRIM(url)!=''";
const knownCategories = ['Education', 'Games', 'Productivity', 'Creative', 'Development'];
const asciiLower = (text: string) => text.replace(/[A-Z]/g, c => c.toLowerCase());
const hex = (text: string) => Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, '0')).join('');
const token = (prefix: string, value: string) => prefix + hex(value);
export type CandidateSource = { id: string } & Record<typeof PUBLIC_CANDIDATE_FIELDS[number], unknown>;

/** Also used by the resumable operational backfill; never stores private projects. */
export function publicCandidateTokens(source: CandidateSource): string {
  const body = asciiLower(['name', 'description', 'category', 'tags'].map(k => String(source[k as keyof CandidateSource] ?? '')).join('\n'));
  let languages: unknown;
  try { languages = source.app_language == null ? undefined : JSON.parse(String(source.app_language))?.languages; }
  catch { return 'w'; }
  if (body.includes('\0') || Array.from(body).length + Array.from(String(source.app_language ?? '')).length > 4096
    || (languages != null && (!Array.isArray(languages) || languages.some(v => typeof v !== 'string')))) return 'w';
  const words = new Set<string>();
  const chars = Array.from(body);
  for (let i = 0; i + 1 < chars.length; i++) words.add(token('g', chars[i] + chars[i + 1]));
  const category = String(source.category ?? '');
  words.add(token('c', category));
  if (!knownCategories.includes(category)) words.add('o');
  try {
    const tags: unknown = JSON.parse(String(source.tags ?? 'null'));
    if (category === 'Education' && Array.isArray(tags) && tags.some(t => typeof t === 'string' && asciiLower(t) === 'game')) words.add(token('c', 'Games'));
  } catch { /* Original Games predicate ignores invalid tag JSON. */ }
  for (const code of (languages as string[] | null | undefined)?.length ? languages as string[] : ['und']) words.add(token('l', code));
  words.add('e' + String(source.is_extension_supported));
  return Array.from(words).join(' ');
}

const bodySql = "LOWER(COALESCE(name,'')||char(10)||COALESCE(description,'')||char(10)||COALESCE(category,'')||char(10)||COALESCE(tags,''))";
const safeLanguage = "CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END";
const langs = `json_extract(${safeLanguage},'$.languages')`;
const tokensSql = `SELECT CASE WHEN instr(body,char(0))>0 OR length(body)+COALESCE(length(app_language),0)>4096
  OR (app_language IS NOT NULL AND NOT json_valid(app_language))
  OR COALESCE(json_type(${safeLanguage},'$.languages'),'null') NOT IN ('null','array')
  OR EXISTS(SELECT 1 FROM json_each(CASE WHEN json_type(${safeLanguage},'$.languages')='array' THEN ${langs} ELSE '[]' END) WHERE type!='text')
  THEN 'w' ELSE
    COALESCE((WITH RECURSIVE positions(i) AS (SELECT 1 WHERE length(body)>1 UNION ALL SELECT i+1 FROM positions WHERE i+1<length(body))
      SELECT group_concat('g'||lower(hex(substr(body,i,2))),' ') FROM positions),'')
    ||' c'||lower(hex(COALESCE(category,'')))
    ||CASE WHEN COALESCE(category,'') NOT IN ('Education','Games','Productivity','Creative','Development') THEN ' o' ELSE '' END
    ||CASE WHEN category='Education' AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(tags) THEN CASE WHEN json_type(tags)='array' THEN tags ELSE '[]' END ELSE '[]' END) WHERE type='text' AND lower(value)='game') THEN ' c47616d6573' ELSE '' END
    ||COALESCE((SELECT group_concat(' l'||lower(hex(value)),'') FROM json_each(CASE WHEN json_type(${safeLanguage},'$.languages')='array' THEN ${langs} ELSE '[]' END)),' l756e64')
    ||' e'||COALESCE(is_extension_supported,'null') END AS tokens
  FROM (SELECT *,${bodySql} AS body FROM projects WHERE id=NEW.id AND ${PUBLIC_CANDIDATE_ELIGIBLE})`;
const sourceChanged = PUBLIC_CANDIDATE_FIELDS.map(k => `OLD.${k} IS NOT NEW.${k}`).join(' OR ');
export const PUBLIC_CANDIDATE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS public_explore_candidate_meta(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL)',
  'INSERT OR IGNORE INTO public_explore_candidate_meta(id,version) VALUES(1,0)',
  'CREATE TABLE IF NOT EXISTS public_explore_candidate_rows(row_id INTEGER PRIMARY KEY,project_id TEXT NOT NULL UNIQUE,tokens TEXT NOT NULL)',
  "CREATE VIRTUAL TABLE IF NOT EXISTS public_explore_candidate_fts USING fts5(tokens,content='public_explore_candidate_rows',content_rowid='row_id',tokenize='ascii',detail=none,columnsize=0)",
  `CREATE TRIGGER IF NOT EXISTS public_candidate_row_insert AFTER INSERT ON public_explore_candidate_rows BEGIN
    INSERT INTO public_explore_candidate_fts(rowid,tokens) VALUES(NEW.row_id,NEW.tokens); END`,
  `CREATE TRIGGER IF NOT EXISTS public_candidate_row_delete AFTER DELETE ON public_explore_candidate_rows BEGIN
    INSERT INTO public_explore_candidate_fts(public_explore_candidate_fts,rowid,tokens) VALUES('delete',OLD.row_id,OLD.tokens); END`,
  `CREATE TRIGGER IF NOT EXISTS public_candidate_source_insert AFTER INSERT ON projects BEGIN
    INSERT INTO public_explore_candidate_rows(project_id,tokens) SELECT NEW.id,tokens FROM (${tokensSql}); END`,
  `CREATE TRIGGER IF NOT EXISTS public_candidate_source_delete AFTER DELETE ON projects BEGIN
    DELETE FROM public_explore_candidate_rows WHERE project_id=OLD.id; END`,
  `CREATE TRIGGER IF NOT EXISTS public_candidate_source_update AFTER UPDATE OF ${PUBLIC_CANDIDATE_FIELDS.join(',')} ON projects
    WHEN ${sourceChanged} BEGIN
    DELETE FROM public_explore_candidate_rows WHERE project_id=OLD.id;
    INSERT INTO public_explore_candidate_rows(project_id,tokens) SELECT NEW.id,tokens FROM (${tokensSql}); END`,
];

/** CAS avoids overwriting newer source-trigger results during an online backfill. */
export function publicCandidateBackfillBatch(sources: CandidateSource[]): { sql: string; params: unknown[] } {
  if (!sources.length || sources.length > 50) throw new RangeError('Candidate backfill batch must contain 1–50 projects');
  const columns = ['candidate_id', 'candidate_tokens', ...PUBLIC_CANDIDATE_FIELDS.map((_,i) => 'v'+i)];
  const values = sources.map(source => [source.id, publicCandidateTokens(source), ...PUBLIC_CANDIDATE_FIELDS.map(k => source[k])]);
  const encoded = JSON.stringify(values);
  const compact = new TextEncoder().encode(encoded).byteLength <= 524288;
  if (!compact && sources.length > 1) throw new RangeError('Candidate batch exceeds 512 KiB; split it');
  // One JSON bind avoids the 100-bind ceiling. Large single sources retain the
  // original typed VALUES path so JSON escaping cannot exceed a bind's limit.
  const input = compact ? `SELECT ${columns.map((_,i) => `json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?)`
    : `VALUES (${columns.map(() => '?').join(',')})`;
  return {
    sql: `WITH input(${columns.join(',')}) AS (${input})
      INSERT INTO public_explore_candidate_rows(project_id,tokens)
      SELECT p.id,input.candidate_tokens FROM input JOIN projects p INDEXED BY sqlite_autoindex_projects_1 ON p.id=input.candidate_id
      WHERE ${PUBLIC_CANDIDATE_ELIGIBLE} AND ${PUBLIC_CANDIDATE_FIELDS.map((k,i) => `p.${k} IS input.v${i}`).join(' AND ')}
      ON CONFLICT(project_id) DO NOTHING`,
    params: compact ? [encoded] : values[0],
  };
}
export function publicCandidateBackfill(source: CandidateSource): { sql: string; params: unknown[] } {
  return publicCandidateBackfillBatch([source]);
}
export const PUBLIC_CANDIDATE_READY_SQL = `UPDATE public_explore_candidate_meta SET version=1 WHERE id=1 AND NOT EXISTS(
  SELECT 1 FROM projects p WHERE ${PUBLIC_CANDIDATE_ELIGIBLE} AND NOT EXISTS(SELECT 1 FROM public_explore_candidate_rows r WHERE r.project_id=p.id)) RETURNING version`;

export interface CandidateOptions { search?: string; category?: string; tag?: string; languages?: string[]; isExtensionSupported?: boolean }
export function publicCandidateMatch(options: CandidateOptions): string | undefined {
  // The und bucket includes most legacy projects. Its index postings cost more
  // than a recent seek; retain the original path for this broad filter.
  if (options.languages?.length === 1 && options.languages[0] === 'und' && !options.search && !options.category && !options.tag && typeof options.isExtensionSupported !== 'boolean') return undefined;
  const groups: string[] = [];
  const quoted = (word: string) => '"' + word + '"';
  for (const [value, lower] of [[options.search, true], [options.tag, false]] as const) {
    if (!value) continue;
    const pattern = (lower ? value.toLowerCase() : asciiLower(value)).split('\0')[0];
    const span = pattern.split(/[%_]/).sort((a,b) => Array.from(b).length-Array.from(a).length)[0];
    const chars = Array.from(span);
    // Any four necessary bigrams narrow candidates; original LIKE checks the whole pattern.
    const words = new Set<string>();
    for (let i=0; i+1<chars.length && words.size<4; i++) words.add(token('g',chars[i]+chars[i+1]));
    groups.push(...Array.from(words, quoted));
  }
  if (options.category) groups.push(quoted(options.category === 'Other' ? 'o' : token('c',options.category)));
  if (options.languages) {
    const codes = new Set(options.languages);
    if (options.languages.some(c => c !== 'und')) codes.add('zxx');
    groups.push('(' + (codes.size ? Array.from(codes,c => quoted(token('l',c))).join(' OR ') : '"neverlanguagecandidate"') + ')');
  }
  if (typeof options.isExtensionSupported === 'boolean') groups.push('"e' + (options.isExtensionSupported ? '1' : '0') + '"');
  return groups.length ? '(' + groups.join(' AND ') + ') OR "w"' : undefined;
}
export async function publicCandidateReady(db: D1Database): Promise<boolean> {
  try { return (await db.prepare('SELECT version FROM public_explore_candidate_meta WHERE id=1').first<{version:number}>())?.version === 1; }
  catch (error) {
    if (/no such table: public_explore_candidate_meta/.test(String(error))) return false;
    throw error;
  }
}
export function publicCandidatePredicate(id: 'p.id' | 'projects.id'): string {
  return `${id} IN (SELECT project_id FROM public_explore_candidate_rows WHERE row_id IN (
    SELECT rowid FROM public_explore_candidate_fts WHERE public_explore_candidate_fts MATCH ?))`;
}
