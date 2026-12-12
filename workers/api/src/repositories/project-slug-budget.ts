export const LIVE_SLUG_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_projects_live_slug
  ON projects(slug,id) WHERE (is_deleted=0 OR is_deleted IS NULL)`;

export function occupiedSlugQuery(base: string, requested: string, exclude?: string) {
  const active = '(is_deleted=0 OR is_deleted IS NULL)';
  return {
    sql: `SELECT slug FROM projects INDEXED BY idx_projects_live_slug
      WHERE slug IN (?,?) AND ${active} AND (? IS NULL OR id<>?)
      UNION
      SELECT slug FROM projects INDEXED BY idx_projects_live_slug
      WHERE slug>=? AND slug<? AND ${active} AND (? IS NULL OR id<>?)
        AND substr(slug,?,1) BETWEEN '0' AND '9' AND length(slug)<=?`,
    params: [requested, base, exclude ?? null, exclude ?? null,
      base + '-', base + '.', exclude ?? null, exclude ?? null, base.length + 2, base.length + 6],
  };
}
