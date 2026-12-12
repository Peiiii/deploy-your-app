CREATE TABLE IF NOT EXISTS public_explore_candidate_meta(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL);

INSERT OR IGNORE INTO public_explore_candidate_meta(id,version) VALUES(1,0);

CREATE TABLE IF NOT EXISTS public_explore_candidate_rows(row_id INTEGER PRIMARY KEY,project_id TEXT NOT NULL UNIQUE,tokens TEXT NOT NULL);

CREATE VIRTUAL TABLE IF NOT EXISTS public_explore_candidate_fts USING fts5(tokens,content='public_explore_candidate_rows',content_rowid='row_id',tokenize='ascii',detail=none,columnsize=0);

CREATE TRIGGER IF NOT EXISTS public_candidate_row_insert AFTER INSERT ON public_explore_candidate_rows BEGIN
    INSERT INTO public_explore_candidate_fts(rowid,tokens) VALUES(NEW.row_id,NEW.tokens); END;

CREATE TRIGGER IF NOT EXISTS public_candidate_row_delete AFTER DELETE ON public_explore_candidate_rows BEGIN
    INSERT INTO public_explore_candidate_fts(public_explore_candidate_fts,rowid,tokens) VALUES('delete',OLD.row_id,OLD.tokens); END;

CREATE TRIGGER IF NOT EXISTS public_candidate_source_insert AFTER INSERT ON projects BEGIN
    INSERT INTO public_explore_candidate_rows(project_id,tokens) SELECT NEW.id,tokens FROM (SELECT CASE WHEN instr(body,char(0))>0 OR length(body)+COALESCE(length(app_language),0)>4096
  OR (app_language IS NOT NULL AND NOT json_valid(app_language))
  OR COALESCE(json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages'),'null') NOT IN ('null','array')
  OR EXISTS(SELECT 1 FROM json_each(CASE WHEN json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages')='array' THEN json_extract(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages') ELSE '[]' END) WHERE type!='text')
  THEN 'w' ELSE
    COALESCE((WITH RECURSIVE positions(i) AS (SELECT 1 WHERE length(body)>1 UNION ALL SELECT i+1 FROM positions WHERE i+1<length(body))
      SELECT group_concat('g'||lower(hex(substr(body,i,2))),' ') FROM positions),'')
    ||' c'||lower(hex(COALESCE(category,'')))
    ||CASE WHEN COALESCE(category,'') NOT IN ('Education','Games','Productivity','Creative','Development') THEN ' o' ELSE '' END
    ||CASE WHEN category='Education' AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(tags) THEN CASE WHEN json_type(tags)='array' THEN tags ELSE '[]' END ELSE '[]' END) WHERE type='text' AND lower(value)='game') THEN ' c47616d6573' ELSE '' END
    ||COALESCE((SELECT group_concat(' l'||lower(hex(value)),'') FROM json_each(CASE WHEN json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages')='array' THEN json_extract(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages') ELSE '[]' END)),' l756e64')
    ||' e'||COALESCE(is_extension_supported,'null') END AS tokens
  FROM (SELECT *,LOWER(COALESCE(name,'')||char(10)||COALESCE(description,'')||char(10)||COALESCE(category,'')||char(10)||COALESCE(tags,'')) AS body FROM projects WHERE id=NEW.id AND is_public=1 AND status='Live' AND (is_deleted=0 OR is_deleted IS NULL) AND url IS NOT NULL AND TRIM(url)!='')); END;

CREATE TRIGGER IF NOT EXISTS public_candidate_source_delete AFTER DELETE ON projects BEGIN
    DELETE FROM public_explore_candidate_rows WHERE project_id=OLD.id; END;

CREATE TRIGGER IF NOT EXISTS public_candidate_source_update AFTER UPDATE OF name,description,category,tags,app_language,is_extension_supported,is_public,is_deleted,status,url ON projects
    WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.category IS NOT NEW.category OR OLD.tags IS NOT NEW.tags OR OLD.app_language IS NOT NEW.app_language OR OLD.is_extension_supported IS NOT NEW.is_extension_supported OR OLD.is_public IS NOT NEW.is_public OR OLD.is_deleted IS NOT NEW.is_deleted OR OLD.status IS NOT NEW.status OR OLD.url IS NOT NEW.url BEGIN
    DELETE FROM public_explore_candidate_rows WHERE project_id=OLD.id;
    INSERT INTO public_explore_candidate_rows(project_id,tokens) SELECT NEW.id,tokens FROM (SELECT CASE WHEN instr(body,char(0))>0 OR length(body)+COALESCE(length(app_language),0)>4096
  OR (app_language IS NOT NULL AND NOT json_valid(app_language))
  OR COALESCE(json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages'),'null') NOT IN ('null','array')
  OR EXISTS(SELECT 1 FROM json_each(CASE WHEN json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages')='array' THEN json_extract(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages') ELSE '[]' END) WHERE type!='text')
  THEN 'w' ELSE
    COALESCE((WITH RECURSIVE positions(i) AS (SELECT 1 WHERE length(body)>1 UNION ALL SELECT i+1 FROM positions WHERE i+1<length(body))
      SELECT group_concat('g'||lower(hex(substr(body,i,2))),' ') FROM positions),'')
    ||' c'||lower(hex(COALESCE(category,'')))
    ||CASE WHEN COALESCE(category,'') NOT IN ('Education','Games','Productivity','Creative','Development') THEN ' o' ELSE '' END
    ||CASE WHEN category='Education' AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(tags) THEN CASE WHEN json_type(tags)='array' THEN tags ELSE '[]' END ELSE '[]' END) WHERE type='text' AND lower(value)='game') THEN ' c47616d6573' ELSE '' END
    ||COALESCE((SELECT group_concat(' l'||lower(hex(value)),'') FROM json_each(CASE WHEN json_type(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages')='array' THEN json_extract(CASE WHEN app_language IS NULL THEN '{}' WHEN json_valid(app_language) THEN app_language ELSE '{}' END,'$.languages') ELSE '[]' END)),' l756e64')
    ||' e'||COALESCE(is_extension_supported,'null') END AS tokens
  FROM (SELECT *,LOWER(COALESCE(name,'')||char(10)||COALESCE(description,'')||char(10)||COALESCE(category,'')||char(10)||COALESCE(tags,'')) AS body FROM projects WHERE id=NEW.id AND is_public=1 AND status='Live' AND (is_deleted=0 OR is_deleted IS NULL) AND url IS NOT NULL AND TRIM(url)!='')); END;
