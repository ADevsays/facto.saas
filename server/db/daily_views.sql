-- Daily Views Table
CREATE TABLE IF NOT EXISTS daily_views (
  date date PRIMARY KEY,
  views integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_views_date ON daily_views (date DESC);

CREATE OR REPLACE FUNCTION increment_daily_views(p_date date, p_increment integer DEFAULT 1)
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO daily_views (date, views, created_at, updated_at)
  VALUES (p_date, GREATEST(p_increment, 0), now(), now())
  ON CONFLICT (date) DO UPDATE
  SET views = daily_views.views + GREATEST(EXCLUDED.views, 0),
      updated_at = now();
$$;
REVOKE EXECUTE ON FUNCTION increment_daily_views(date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_daily_views(date, integer) TO service_role;

CREATE OR REPLACE FUNCTION increment_saas_entry_views(p_saas_id uuid)
RETURNS bigint
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE saas_entries
  SET views = COALESCE(views, 0) + 1
  WHERE id = p_saas_id
  RETURNING views;
$$;
REVOKE EXECUTE ON FUNCTION increment_saas_entry_views(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_saas_entry_views(uuid) TO service_role;
