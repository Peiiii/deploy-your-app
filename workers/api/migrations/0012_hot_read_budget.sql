CREATE INDEX IF NOT EXISTS idx_projects_live_slug
  ON projects(slug,id) WHERE (is_deleted=0 OR is_deleted IS NULL);

CREATE TABLE IF NOT EXISTS explore_rec_feature_generation (
    id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER NOT NULL, epoch TEXT NOT NULL
  );

INSERT OR IGNORE INTO explore_rec_feature_generation VALUES(1,0,lower(hex(randomblob(16))));

CREATE TABLE IF NOT EXISTS explore_rec_feature_snapshot (
    part INTEGER PRIMARY KEY, generation INTEGER NOT NULL, payload TEXT NOT NULL
  );

CREATE TRIGGER IF NOT EXISTS explore_rec_feature_snapshot_insert
    AFTER INSERT ON explore_rec_features BEGIN
      UPDATE explore_rec_feature_generation SET generation=generation+1 WHERE id=1;
      DELETE FROM explore_rec_feature_snapshot;
    END;

CREATE TRIGGER IF NOT EXISTS explore_rec_feature_snapshot_update
    AFTER UPDATE ON explore_rec_features BEGIN
      UPDATE explore_rec_feature_generation SET generation=generation+1 WHERE id=1;
      DELETE FROM explore_rec_feature_snapshot;
    END;

CREATE TRIGGER IF NOT EXISTS explore_rec_feature_snapshot_delete
    AFTER DELETE ON explore_rec_features BEGIN
      UPDATE explore_rec_feature_generation SET generation=generation+1 WHERE id=1;
      DELETE FROM explore_rec_feature_snapshot;
    END;
