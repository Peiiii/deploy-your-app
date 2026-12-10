-- Bound recurring lookups to matching rows rather than the full history.
CREATE INDEX IF NOT EXISTS idx_deployment_attempts_provider_started
  ON deployment_attempts(provider_deployment_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_deployment_attempts_pending
  ON deployment_attempts(started_at)
  WHERE status IN ('started', 'accepted') AND provider_deployment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_projects_pending_storage
  ON projects(updated_at, id) WHERE storage_deletion_pending = 1;
-- Retain legacy repair without scanning every project on each isolate start.
CREATE INDEX IF NOT EXISTS idx_projects_missing_timestamps
  ON projects(id) WHERE created_at IS NULL OR updated_at IS NULL
    OR (last_success_at IS NULL AND status = 'Live');
CREATE INDEX IF NOT EXISTS idx_explore_rec_calls_created
  ON explore_rec_calls(created_at);
CREATE INDEX IF NOT EXISTS idx_explore_rec_events_created
  ON explore_rec_events(created_at);
CREATE INDEX IF NOT EXISTS idx_explore_rec_batches_expiry
  ON explore_rec_batches(expires_at);
CREATE INDEX IF NOT EXISTS idx_explore_rec_rate_expiry
  ON explore_rec_rate(expires_at);
-- Match the actual directory predicates and ordering, including legacy NULLs.
CREATE INDEX IF NOT EXISTS idx_projects_explore_recent
  ON projects(julianday(last_deployed) DESC, last_deployed DESC, id ASC)
  WHERE (is_deleted = 0 OR is_deleted IS NULL) AND is_public = 1
    AND status = 'Live' AND url IS NOT NULL AND TRIM(url) != '';
CREATE INDEX IF NOT EXISTS idx_projects_public_feed_recent
  ON projects(last_deployed DESC, id ASC)
  WHERE (is_deleted = 0 OR is_deleted IS NULL) AND is_public = 1
    AND status = 'Live' AND url IS NOT NULL AND TRIM(url) != '';
