CREATE TABLE IF NOT EXISTS public_explore_aggregates (
    cache_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, payload TEXT NOT NULL
  );

CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_insert AFTER INSERT ON projects
    BEGIN DELETE FROM public_explore_aggregates; END;

CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_delete AFTER DELETE ON projects
    BEGIN DELETE FROM public_explore_aggregates; END;

CREATE TRIGGER IF NOT EXISTS public_explore_aggregates_update
    AFTER UPDATE OF is_public,is_deleted,status,url,app_language,category,tags,is_extension_supported,name,description ON projects
    WHEN OLD.is_public IS NOT NEW.is_public OR OLD.is_deleted IS NOT NEW.is_deleted
      OR OLD.status IS NOT NEW.status OR OLD.url IS NOT NEW.url
      OR OLD.app_language IS NOT NEW.app_language OR OLD.category IS NOT NEW.category
      OR OLD.tags IS NOT NEW.tags OR OLD.is_extension_supported IS NOT NEW.is_extension_supported
      OR OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description
    BEGIN DELETE FROM public_explore_aggregates; END;
