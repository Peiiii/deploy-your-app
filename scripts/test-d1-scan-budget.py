"""Exercise real SQLite query plans and unchanged results with historical rows."""
import pathlib
import sqlite3

root = pathlib.Path(__file__).resolve().parents[1]
db = sqlite3.connect(':memory:')
db.executescript('''
CREATE TABLE deployment_attempts(id TEXT PRIMARY KEY, provider_deployment_id TEXT, started_at TEXT, status TEXT);
CREATE TABLE projects(id TEXT PRIMARY KEY, updated_at TEXT, created_at TEXT, last_success_at TEXT,
  status TEXT, storage_deletion_pending INTEGER, last_deployed TEXT, is_deleted INTEGER, is_public INTEGER, url TEXT);
CREATE INDEX idx_projects_public_sort ON projects(is_deleted,is_public,status,last_deployed);
CREATE TABLE explore_rec_calls(id TEXT PRIMARY KEY,created_at INTEGER);
CREATE TABLE explore_rec_events(id TEXT PRIMARY KEY,created_at INTEGER);
CREATE TABLE explore_rec_batches(id TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE explore_rec_rate(bucket TEXT PRIMARY KEY,expires_at INTEGER);
''')
for i in range(3000):
    db.execute('INSERT INTO deployment_attempts VALUES(?,?,?,?)', (str(i), 'provider'+str(i), f'{i:08}', 'succeeded'))
    db.execute('INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)', (str(i), 'ok', 'ok', 'ok', 'Live', 0, f'{i:08}', 0, 1, 'https://example.invalid'))
for row in [('a','provider-new','00000002','started'), ('b','provider-new','00000003','accepted'), ('c',None,'00000001','started')]:
    db.execute('INSERT INTO deployment_attempts VALUES(?,?,?,?)', row)
db.execute("UPDATE projects SET storage_deletion_pending=1,updated_at='before' WHERE id='10'")
db.execute("UPDATE projects SET created_at=NULL WHERE id='11'")
db.execute("UPDATE projects SET last_success_at=NULL,status='Building' WHERE id='12'")
db.execute("UPDATE projects SET is_deleted=NULL WHERE id='13'")
db.execute("UPDATE projects SET is_public=0 WHERE id='14'")
db.execute("UPDATE projects SET url='' WHERE id='15'")
queries = {
 'provider': ("SELECT id FROM deployment_attempts WHERE provider_deployment_id=? ORDER BY started_at DESC LIMIT 1", ['provider-new'], 'idx_deployment_attempts_provider_started'),
 'pending': ("SELECT id FROM deployment_attempts WHERE status IN ('started','accepted') AND provider_deployment_id IS NOT NULL ORDER BY started_at ASC LIMIT 20", [], 'idx_deployment_attempts_pending'),
 'storage': ('SELECT id FROM projects WHERE storage_deletion_pending=1 ORDER BY updated_at,id LIMIT 10', [], 'idx_projects_pending_storage'),
 'backfill': ("SELECT id FROM projects WHERE created_at IS NULL OR updated_at IS NULL OR (last_success_at IS NULL AND status='Live')", [], 'idx_projects_missing_timestamps'),
 'feed': ("SELECT id FROM projects WHERE (is_deleted=0 OR is_deleted IS NULL) AND is_public=1 AND status='Live' AND url IS NOT NULL AND TRIM(url)!='' ORDER BY last_deployed DESC,id ASC LIMIT 24", [], 'idx_projects_public_feed_recent'),
 'explore': ("SELECT id FROM projects WHERE (is_deleted=0 OR is_deleted IS NULL) AND is_public=1 AND status='Live' AND url IS NOT NULL AND TRIM(url)!='' ORDER BY julianday(last_deployed) DESC,last_deployed DESC,id ASC LIMIT 24", [], 'idx_projects_explore_recent'),
}
before = {name: db.execute(sql, params).fetchall() for name,(sql,params,_) in queries.items()}
migration = (root/'workers/api/migrations/0010_d1_scan_budget.sql').read_text()
db.executescript(migration)
db.executescript(migration)
for name,(sql,params,index) in queries.items():
    assert db.execute(sql, params).fetchall() == before[name], name
    planned_sql = sql.replace('FROM projects', 'FROM projects INDEXED BY '+index) if name in ('feed','explore') else sql
    assert db.execute(planned_sql, params).fetchall() == before[name], name
    plan = str(db.execute('EXPLAIN QUERY PLAN '+planned_sql, params).fetchall())
    assert index in plan, (name, plan)
    assert 'TEMP B-TREE' not in plan, (name, plan)
assert before['provider'] == [('b',)]
assert before['pending'] == [('a',),('b',)]
assert before['backfill'] == [('11',)]
for table,column in [('explore_rec_calls','created_at'),('explore_rec_events','created_at'),('explore_rec_batches','expires_at'),('explore_rec_rate','expires_at')]:
    key = 'bucket' if table.endswith('rate') else 'id'
    db.executemany(f'INSERT INTO {table} VALUES(?,?)', [('expired',1),('current',1000)])
    plan = str(db.execute(f'EXPLAIN QUERY PLAN DELETE FROM {table} WHERE {column}<?', [50]).fetchall())
    assert 'USING INDEX' in plan, plan
    db.execute(f'DELETE FROM {table} WHERE {column}<?', [50])
    assert db.execute(f'SELECT {key} FROM {table}').fetchall() == [('current',)]
db.execute("UPDATE projects SET created_at=COALESCE(created_at,last_deployed),updated_at=COALESCE(updated_at,last_deployed),last_success_at=CASE WHEN last_success_at IS NULL AND status='Live' THEN last_deployed ELSE last_success_at END WHERE created_at IS NULL OR updated_at IS NULL OR (last_success_at IS NULL AND status='Live')")
assert db.execute(queries['backfill'][0]).fetchall() == []
print('D1 scan budget: six query plans/results, four indexed expiry paths, NULL/legacy repair and idempotent migration passed')
