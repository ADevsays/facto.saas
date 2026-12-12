CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS hunt_entries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saas_id             uuid NOT NULL UNIQUE REFERENCES saas_entries(id) ON DELETE CASCADE,
  created_by_founder_id uuid REFERENCES founders(id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'pending_review', 'published', 'hidden')),
  tagline             varchar(140),
  launch_date         date,
  launched_at         timestamptz,
  upvotes_count       integer NOT NULL DEFAULT 0 CHECK (upvotes_count >= 0),
  downvotes_count     integer NOT NULL DEFAULT 0 CHECK (downvotes_count >= 0),
  vote_score          integer GENERATED ALWAYS AS (upvotes_count - downvotes_count) STORED,
  rating_sum          integer NOT NULL DEFAULT 0 CHECK (rating_sum >= 0),
  rating_count        integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  rating_average      numeric(3,2) GENERATED ALWAYS AS (
                        CASE WHEN rating_count = 0 THEN NULL
                        ELSE rating_sum::numeric / rating_count END
                      ) STORED,
  comments_count      integer NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (
    status NOT IN ('published', 'hidden') OR
    (launch_date IS NOT NULL AND launched_at IS NOT NULL AND tagline IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hunt_actors (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_digest        text NOT NULL UNIQUE,
  last_founder_id     uuid REFERENCES founders(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hunt_votes (
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  value               smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, actor_id)
);

CREATE TABLE IF NOT EXISTS hunt_ratings (
  saas_id             uuid NOT NULL REFERENCES hunt_entries(saas_id) ON DELETE CASCADE,
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  rating              smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (saas_id, actor_id)
);

CREATE TABLE IF NOT EXISTS hunt_comments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  parent_id           uuid REFERENCES hunt_comments(id) ON DELETE CASCADE,
  root_id             uuid NOT NULL REFERENCES hunt_comments(id) ON DELETE CASCADE
                      DEFERRABLE INITIALLY DEFERRED,
  depth               smallint NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 8),
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  founder_id          uuid REFERENCES founders(id) ON DELETE SET NULL,
  author_name         varchar(40) NOT NULL,
  body                text NOT NULL,
  status              text NOT NULL DEFAULT 'published'
                      CHECK (status IN ('published', 'pending_review', 'hidden', 'deleted')),
  moderation_reason   text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CHECK (
    (status = 'deleted' AND body = '') OR
    (status <> 'deleted' AND char_length(body) BETWEEN 2 AND 2000)
  ),
  CHECK (
    (depth = 0 AND parent_id IS NULL AND root_id = id) OR
    (depth > 0 AND parent_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hunt_media (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  sort_order          smallint NOT NULL CHECK (sort_order BETWEEN 0 AND 7),
  avif_key            text NOT NULL,
  webp_key            text NOT NULL,
  thumbnail_key       text NOT NULL,
  width               integer NOT NULL CHECK (width > 0),
  height              integer NOT NULL CHECK (height > 0),
  avif_bytes          integer NOT NULL CHECK (avif_bytes > 0),
  webp_bytes          integer NOT NULL CHECK (webp_bytes > 0),
  alt_text            varchar(160) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_hunt_media_entry_order
    UNIQUE (entry_id, sort_order) DEFERRABLE INITIALLY IMMEDIATE,
  UNIQUE (avif_key),
  UNIQUE (webp_key),
  UNIQUE (thumbnail_key)
);

CREATE TABLE IF NOT EXISTS hunt_media_uploads (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  upload_reference    text NOT NULL UNIQUE,
  original_filename   text NOT NULL,
  declared_mime       text NOT NULL,
  declared_bytes      integer NOT NULL CHECK (declared_bytes > 0),
  status              text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  media_id            uuid REFERENCES hunt_media(id) ON DELETE SET NULL,
  error_code          text,
  expires_at          timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hunt_rate_limits (
  bucket_key          text NOT NULL,
  action              text NOT NULL,
  window_started_at   timestamptz NOT NULL,
  request_count       integer NOT NULL DEFAULT 1 CHECK (request_count > 0),
  expires_at          timestamptz NOT NULL,
  PRIMARY KEY (bucket_key, action, window_started_at)
);

CREATE INDEX IF NOT EXISTS idx_hunt_entries_status_date
  ON hunt_entries (status, launch_date DESC, vote_score DESC, launched_at ASC);
CREATE INDEX IF NOT EXISTS idx_hunt_votes_entry_value
  ON hunt_votes (entry_id, value);

ALTER TABLE hunt_votes ADD COLUMN IF NOT EXISTS voter_key text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hunt_votes_voter_key_format') THEN
    ALTER TABLE hunt_votes ADD CONSTRAINT hunt_votes_voter_key_format
      CHECK (voter_key IS NULL OR voter_key ~ '^[0-9a-f]{64}$');
  END IF;
END $$;

-- Índice único parcial: como máximo un voto activo por clave de dispositivo y entrada.
CREATE UNIQUE INDEX IF NOT EXISTS uq_hunt_votes_entry_voter_key
  ON hunt_votes (entry_id, voter_key) WHERE voter_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hunt_comments_roots
  ON hunt_comments (entry_id, root_id, created_at ASC)
  WHERE status IN ('published', 'deleted');
CREATE INDEX IF NOT EXISTS idx_hunt_comments_parent
  ON hunt_comments (parent_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_hunt_media_entry_order
  ON hunt_media (entry_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_hunt_uploads_expiry
  ON hunt_media_uploads (expires_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_hunt_rate_limits_expiry
  ON hunt_rate_limits (expires_at);
CREATE INDEX IF NOT EXISTS idx_hunt_entries_founder
  ON hunt_entries (created_by_founder_id);
CREATE INDEX IF NOT EXISTS idx_hunt_actors_founder
  ON hunt_actors (last_founder_id);
CREATE INDEX IF NOT EXISTS idx_hunt_votes_actor
  ON hunt_votes (actor_id);
CREATE INDEX IF NOT EXISTS idx_hunt_ratings_actor
  ON hunt_ratings (actor_id);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_entry
  ON hunt_comments (entry_id);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_root
  ON hunt_comments (root_id);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_actor
  ON hunt_comments (actor_id);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_founder
  ON hunt_comments (founder_id);
CREATE INDEX IF NOT EXISTS idx_hunt_uploads_entry
  ON hunt_media_uploads (entry_id);
CREATE INDEX IF NOT EXISTS idx_hunt_uploads_media
  ON hunt_media_uploads (media_id);

ALTER TABLE hunt_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_actors ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_rate_limits ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hunt_entries, hunt_actors, hunt_votes, hunt_ratings, hunt_comments, hunt_media, hunt_media_uploads, hunt_rate_limits TO service_role;

-- ===== v2: descripción detallada, cuentas, hilo del fundador (ver migrations/20261120_hunt_accounts_long_description.sql) =====
-- Hunt · descripción detallada, cuentas, calificación única por cuenta e hilo del fundador.
-- Idempotente: se puede ejecutar varias veces. No borra datos ni toca hunt_votes.

-- 1. Descripción detallada (texto plano, máximo 2000 caracteres).
ALTER TABLE hunt_entries ADD COLUMN IF NOT EXISTS long_description text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hunt_entries_long_description_len') THEN
    ALTER TABLE hunt_entries ADD CONSTRAINT hunt_entries_long_description_len
      CHECK (long_description IS NULL OR char_length(long_description) <= 2000);
  END IF;
END $$;

-- 2. Cuentas de Hunt: una por correo verificado con OTP (founder_sessions).
CREATE TABLE IF NOT EXISTS hunt_accounts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  display_name  varchar(40) NOT NULL,
  founder_id    uuid REFERENCES founders(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

-- 3. Vínculo de cuenta en comentarios y calificaciones. Los datos anónimos existentes se conservan (account_id NULL).
ALTER TABLE hunt_comments ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES hunt_accounts(id) ON DELETE SET NULL;
ALTER TABLE hunt_comments ADD COLUMN IF NOT EXISTS is_founder boolean NOT NULL DEFAULT false;
ALTER TABLE hunt_ratings  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES hunt_accounts(id) ON DELETE SET NULL;

-- Una sola calificación por cuenta y startup.
CREATE UNIQUE INDEX IF NOT EXISTS uq_hunt_ratings_account ON hunt_ratings (saas_id, account_id) WHERE account_id IS NOT NULL;
-- Un solo comentario raíz de fundador por entrada.
CREATE UNIQUE INDEX IF NOT EXISTS uq_hunt_comments_founder_root ON hunt_comments (entry_id)
  WHERE depth = 0 AND is_founder AND status IN ('published', 'deleted', 'pending_review');
CREATE INDEX IF NOT EXISTS idx_hunt_accounts_founder ON hunt_accounts (founder_id);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_account ON hunt_comments (account_id);
CREATE INDEX IF NOT EXISTS idx_hunt_ratings_account ON hunt_ratings (account_id);

ALTER TABLE hunt_accounts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hunt_accounts TO service_role;

-- 4. Calificación por cuenta (upsert: volver a calificar actualiza la estrella, no suma otra).
DROP FUNCTION IF EXISTS hunt_set_rating_account(uuid, uuid, uuid, smallint);
CREATE FUNCTION hunt_set_rating_account(p_saas_id uuid, p_account_id uuid, p_actor_id uuid, p_rating smallint)
RETURNS TABLE(viewer_rating smallint, rating_average numeric, rating_count integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE old_rating smallint; entry_uuid uuid; rating_actor uuid := p_actor_id; claimed boolean := false;
BEGIN
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'invalid_rating'; END IF;
  SELECT h.id INTO entry_uuid FROM hunt_entries h JOIN saas_entries s ON s.id = h.saas_id
    WHERE h.saas_id = p_saas_id AND h.status = 'published' AND s.status = 'published' AND COALESCE(s.is_incognito, false) = false FOR UPDATE OF h;
  IF entry_uuid IS NULL THEN RAISE EXCEPTION 'entry_not_found'; END IF;

  SELECT r.rating INTO old_rating FROM hunt_ratings r WHERE r.saas_id = p_saas_id AND r.account_id = p_account_id FOR UPDATE;
  IF FOUND THEN
    UPDATE hunt_ratings r SET rating = p_rating, updated_at = now() WHERE r.saas_id = p_saas_id AND r.account_id = p_account_id;
  ELSE
    -- Una calificación anónima previa del mismo navegador se reclama para la cuenta (no se duplica).
    SELECT r.rating INTO old_rating FROM hunt_ratings r WHERE r.saas_id = p_saas_id AND r.actor_id = p_actor_id AND r.account_id IS NULL FOR UPDATE;
    IF FOUND THEN
      UPDATE hunt_ratings r SET rating = p_rating, account_id = p_account_id, updated_at = now() WHERE r.saas_id = p_saas_id AND r.actor_id = p_actor_id;
      claimed := true;
    ELSE
      old_rating := NULL;
      -- Otra cuenta ya usa este navegador para esta startup: la clave primaria exige un actor distinto.
      IF EXISTS (SELECT 1 FROM hunt_ratings r WHERE r.saas_id = p_saas_id AND r.actor_id = p_actor_id) THEN
        INSERT INTO hunt_actors(token_digest) VALUES ('account:' || p_account_id::text)
          ON CONFLICT (token_digest) DO UPDATE SET last_seen_at = now() RETURNING id INTO rating_actor;
      END IF;
      INSERT INTO hunt_ratings(saas_id, actor_id, rating, account_id) VALUES (p_saas_id, rating_actor, p_rating, p_account_id);
    END IF;
  END IF;

  UPDATE hunt_entries AS he SET rating_sum = he.rating_sum - COALESCE(old_rating, 0) + p_rating,
    rating_count = he.rating_count + CASE WHEN old_rating IS NULL THEN 1 ELSE 0 END, updated_at = now()
    WHERE he.id = entry_uuid;
  RETURN QUERY SELECT p_rating, e.rating_average, e.rating_count FROM hunt_entries e WHERE e.id = entry_uuid;
END $$;

-- 5. Comentarios: cuenta, marca de fundador verificado e hilo del fundador.
-- Si existe un comentario raíz del fundador, todo comentario sin padre explícito se publica como respuesta suya.
DROP FUNCTION IF EXISTS hunt_create_comment(uuid, uuid, uuid, text, text, boolean);
DROP FUNCTION IF EXISTS hunt_create_comment(uuid, uuid, uuid, text, text, boolean, uuid);
DROP FUNCTION IF EXISTS hunt_create_comment(uuid, uuid, uuid, uuid, text, text, boolean, uuid, boolean);
CREATE FUNCTION hunt_create_comment(p_entry_id uuid, p_actor_id uuid, p_account_id uuid, p_parent_id uuid, p_author_name text, p_body text,
  p_review boolean DEFAULT false, p_founder_id uuid DEFAULT NULL, p_is_founder boolean DEFAULT false)
RETURNS hunt_comments LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE parent_row hunt_comments; new_id uuid := gen_random_uuid(); new_depth smallint := 0; new_root uuid := new_id;
        created hunt_comments; effective_parent uuid := p_parent_id; founder_root uuid;
BEGIN
  PERFORM 1 FROM hunt_entries h JOIN saas_entries s ON s.id = h.saas_id
    WHERE h.id = p_entry_id AND h.status = 'published' AND s.status = 'published' AND COALESCE(s.is_incognito, false) = false FOR UPDATE OF h;
  IF NOT FOUND THEN RAISE EXCEPTION 'entry_not_found'; END IF;
  IF effective_parent IS NULL THEN
    SELECT c.id INTO founder_root FROM hunt_comments c
      WHERE c.entry_id = p_entry_id AND c.depth = 0 AND c.is_founder AND c.status IN ('published', 'deleted')
      ORDER BY c.created_at ASC LIMIT 1;
    effective_parent := founder_root;
  END IF;
  IF effective_parent IS NOT NULL THEN
    SELECT * INTO parent_row FROM hunt_comments WHERE id = effective_parent AND entry_id = p_entry_id AND status IN ('published','deleted') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'comment_rejected'; END IF;
    new_depth := parent_row.depth + 1; new_root := parent_row.root_id;
    IF new_depth > 8 THEN RAISE EXCEPTION 'comment_depth_exceeded'; END IF;
  END IF;
  INSERT INTO hunt_comments(id, entry_id, parent_id, root_id, depth, actor_id, account_id, founder_id, is_founder, author_name, body, status)
    VALUES(new_id, p_entry_id, effective_parent, new_root, new_depth, p_actor_id, p_account_id, p_founder_id, COALESCE(p_is_founder, false), p_author_name, p_body,
           CASE WHEN p_review THEN 'pending_review' ELSE 'published' END)
    RETURNING * INTO created;
  IF NOT p_review THEN UPDATE hunt_entries SET comments_count = comments_count + 1, updated_at = now() WHERE id = p_entry_id; END IF;
  RETURN created;
END $$;

REVOKE ALL ON FUNCTION hunt_set_rating_account(uuid, uuid, uuid, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_create_comment(uuid, uuid, uuid, uuid, text, text, boolean, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hunt_set_rating_account(uuid, uuid, uuid, smallint) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_create_comment(uuid, uuid, uuid, uuid, text, text, boolean, uuid, boolean) TO service_role;

-- ===== fin v2 =====

DROP FUNCTION IF EXISTS hunt_cast_vote(uuid, uuid, smallint);
CREATE FUNCTION hunt_cast_vote(p_entry_id uuid, p_actor_id uuid, p_value smallint, p_voter_key text DEFAULT NULL)
RETURNS TABLE(viewer_vote smallint, upvotes integer, downvotes integer, vote_score integer, entry_position bigint)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE old_value smallint;
        delta_up integer := 0;
        delta_down integer := 0;
        entry_position bigint;
BEGIN
  IF p_value NOT IN (-1, 1) THEN RAISE EXCEPTION 'invalid_vote'; END IF;
  PERFORM 1 FROM hunt_entries h JOIN saas_entries s ON s.id = h.saas_id
    WHERE h.id = p_entry_id AND h.status = 'published' AND s.status = 'published' AND COALESCE(s.is_incognito, false) = false FOR UPDATE OF h;
  IF NOT FOUND THEN RAISE EXCEPTION 'entry_not_found'; END IF;
  -- Otra cookie (actor distinto) del mismo dispositivo ya votó esta entrada: no suma un segundo voto.
  IF p_voter_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM hunt_votes v WHERE v.entry_id = p_entry_id AND v.voter_key = p_voter_key AND v.actor_id <> p_actor_id
  ) THEN RAISE EXCEPTION 'already_voted'; END IF;
  SELECT v.value INTO old_value FROM hunt_votes v WHERE v.entry_id = p_entry_id AND v.actor_id = p_actor_id FOR UPDATE;
  IF old_value = p_value THEN
    DELETE FROM hunt_votes WHERE entry_id = p_entry_id AND actor_id = p_actor_id;
    delta_up := CASE WHEN p_value = 1 THEN -1 ELSE 0 END;
    delta_down := CASE WHEN p_value = -1 THEN -1 ELSE 0 END;
    old_value := 0;
  ELSE
    BEGIN
      INSERT INTO hunt_votes(entry_id, actor_id, value, voter_key) VALUES(p_entry_id, p_actor_id, p_value, p_voter_key)
        ON CONFLICT(entry_id, actor_id) DO UPDATE SET value = EXCLUDED.value,
          voter_key = COALESCE(EXCLUDED.voter_key, hunt_votes.voter_key), updated_at = now();
    EXCEPTION WHEN unique_violation THEN
      -- Carrera entre dos cookies del mismo dispositivo: el índice parcial gana y el segundo recibe already_voted.
      RAISE EXCEPTION 'already_voted';
    END;
    delta_up := CASE WHEN p_value = 1 THEN 1 ELSE 0 END - CASE WHEN old_value = 1 THEN 1 ELSE 0 END;
    delta_down := CASE WHEN p_value = -1 THEN 1 ELSE 0 END - CASE WHEN old_value = -1 THEN 1 ELSE 0 END;
    old_value := p_value;
  END IF;
  UPDATE hunt_entries SET
    upvotes_count = upvotes_count + delta_up,
    downvotes_count = downvotes_count + delta_down,
    updated_at = now()
  WHERE id = p_entry_id;
  SELECT ranked.position INTO entry_position FROM (
    SELECT h.id, row_number() OVER (ORDER BY h.vote_score DESC, h.upvotes_count DESC, h.rating_average DESC NULLS LAST, h.launched_at ASC, h.id ASC) AS position
    FROM hunt_entries h JOIN saas_entries s ON s.id = h.saas_id
    WHERE h.status = 'published' AND s.status = 'published' AND COALESCE(s.is_incognito, false) = false
      AND h.launch_date = (SELECT launch_date FROM hunt_entries WHERE id = p_entry_id)
  ) ranked WHERE ranked.id = p_entry_id;
  RETURN QUERY SELECT old_value, e.upvotes_count, e.downvotes_count, e.vote_score, entry_position FROM hunt_entries e WHERE e.id = p_entry_id;
END $$;

CREATE OR REPLACE FUNCTION hunt_set_rating(p_saas_id uuid, p_actor_id uuid, p_rating smallint)
RETURNS TABLE(viewer_rating smallint, rating_average numeric, rating_count integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE old_rating smallint; entry_uuid uuid;
BEGIN
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'invalid_rating'; END IF;
  SELECT h.id INTO entry_uuid FROM hunt_entries h JOIN saas_entries s ON s.id = h.saas_id
    WHERE h.saas_id = p_saas_id AND h.status = 'published' AND s.status = 'published' AND COALESCE(s.is_incognito, false) = false FOR UPDATE OF h;
  IF entry_uuid IS NULL THEN RAISE EXCEPTION 'entry_not_found'; END IF;
  SELECT rating INTO old_rating FROM hunt_ratings WHERE saas_id = p_saas_id AND actor_id = p_actor_id FOR UPDATE;
  INSERT INTO hunt_ratings(saas_id, actor_id, rating) VALUES(p_saas_id, p_actor_id, p_rating)
    ON CONFLICT(saas_id, actor_id) DO UPDATE SET rating = EXCLUDED.rating, updated_at = now();
  UPDATE hunt_entries AS he SET rating_sum = he.rating_sum - COALESCE(old_rating, 0) + p_rating,
    rating_count = he.rating_count + CASE WHEN old_rating IS NULL THEN 1 ELSE 0 END, updated_at = now()
    WHERE he.id = entry_uuid;
  RETURN QUERY SELECT p_rating, e.rating_average, e.rating_count FROM hunt_entries e WHERE e.id = entry_uuid;
END $$;

CREATE OR REPLACE FUNCTION consume_hunt_rate_limit(p_bucket_key text, p_action text, p_limit integer, p_window_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE started timestamptz := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds); count_now integer;
BEGIN
  INSERT INTO hunt_rate_limits(bucket_key, action, window_started_at, request_count, expires_at)
    VALUES(p_bucket_key, p_action, started, 1, started + make_interval(secs => p_window_seconds))
    ON CONFLICT(bucket_key, action, window_started_at) DO UPDATE SET request_count = hunt_rate_limits.request_count + 1
    RETURNING request_count INTO count_now;
  RETURN count_now <= p_limit;
END $$;

CREATE OR REPLACE FUNCTION hunt_publish_entry(p_entry_id uuid)
RETURNS hunt_entries LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE current_entry hunt_entries; media_count integer;
BEGIN
  SELECT * INTO current_entry FROM hunt_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'entry_not_found'; END IF;
  IF current_entry.status = 'published' THEN RETURN current_entry; END IF;
  PERFORM 1 FROM saas_entries WHERE id = current_entry.saas_id AND status = 'published' AND COALESCE(is_incognito, false) = false;
  IF NOT FOUND OR char_length(trim(COALESCE(current_entry.tagline, ''))) NOT BETWEEN 10 AND 140 THEN RAISE EXCEPTION 'startup_not_publishable'; END IF;
  SELECT count(*) INTO media_count FROM hunt_media WHERE entry_id = p_entry_id;
  -- Capturas opcionales: 0 a 8.
  IF media_count > 8 THEN RAISE EXCEPTION 'startup_not_publishable'; END IF;
  UPDATE hunt_entries SET status = 'published',
    launch_date = COALESCE(launch_date, (now() AT TIME ZONE 'America/Bogota')::date),
    launched_at = COALESCE(launched_at, now()), updated_at = now()
    WHERE id = p_entry_id RETURNING * INTO current_entry;
  RETURN current_entry;
END $$;

CREATE OR REPLACE FUNCTION hunt_reorder_media(p_entry_id uuid, p_media_ids uuid[])
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE actual_count integer; supplied_count integer;
BEGIN
  PERFORM 1 FROM hunt_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'entry_not_found'; END IF;
  SELECT count(*) INTO actual_count FROM hunt_media WHERE entry_id = p_entry_id;
  supplied_count := COALESCE(cardinality(p_media_ids), 0);
  IF supplied_count <> actual_count OR (SELECT count(DISTINCT id) FROM unnest(p_media_ids) AS ids(id)) <> supplied_count
     OR (SELECT count(*) FROM hunt_media WHERE entry_id = p_entry_id AND id = ANY(p_media_ids)) <> actual_count THEN
    RAISE EXCEPTION 'invalid_media_order';
  END IF;
  SET CONSTRAINTS uq_hunt_media_entry_order DEFERRED;
  UPDATE hunt_media m SET sort_order = (array_position(p_media_ids, m.id) - 1)::smallint WHERE m.entry_id = p_entry_id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION hunt_edit_comment(p_comment_id uuid, p_actor_id uuid, p_body text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE changed integer;
BEGIN
  UPDATE hunt_comments SET body = p_body, updated_at = now()
    WHERE id = p_comment_id AND actor_id = p_actor_id AND status = 'published' AND created_at >= now() - interval '15 minutes';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed = 0 THEN RAISE EXCEPTION 'comment_rejected'; END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION hunt_delete_comment(p_comment_id uuid, p_actor_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE target hunt_comments; has_children boolean;
BEGIN
  SELECT * INTO target FROM hunt_comments WHERE id = p_comment_id AND actor_id = p_actor_id AND status = 'published' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'comment_rejected'; END IF;
  SELECT EXISTS(SELECT 1 FROM hunt_comments WHERE parent_id = p_comment_id) INTO has_children;
  IF has_children THEN
    UPDATE hunt_comments SET status = 'deleted', body = '', author_name = '', deleted_at = now(), updated_at = now() WHERE id = p_comment_id;
  ELSE
    DELETE FROM hunt_comments WHERE id = p_comment_id;
  END IF;
  UPDATE hunt_entries SET comments_count = GREATEST(0, comments_count - 1), updated_at = now() WHERE id = target.entry_id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION hunt_update_comment_status(p_comment_id uuid, p_status text, p_reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE target hunt_comments; delta integer := 0;
BEGIN
  IF p_status NOT IN ('published','pending_review','hidden','deleted') THEN RAISE EXCEPTION 'comment_rejected'; END IF;
  SELECT * INTO target FROM hunt_comments WHERE id = p_comment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'comment_rejected'; END IF;
  IF p_status = 'published' AND target.status = 'deleted' THEN RAISE EXCEPTION 'comment_rejected'; END IF;
  IF target.status = 'published' AND p_status <> 'published' THEN delta := -1;
  ELSIF target.status <> 'published' AND p_status = 'published' THEN delta := 1; END IF;
  IF p_status IN ('deleted','hidden') AND EXISTS(SELECT 1 FROM hunt_comments WHERE parent_id = p_comment_id) THEN
    UPDATE hunt_comments SET status = 'deleted', body = '', author_name = '', deleted_at = now(), moderation_reason = p_reason, updated_at = now() WHERE id = p_comment_id;
  ELSIF p_status = 'deleted' THEN
    DELETE FROM hunt_comments WHERE id = p_comment_id;
  ELSE
    UPDATE hunt_comments SET status = p_status, moderation_reason = p_reason, updated_at = now() WHERE id = p_comment_id;
  END IF;
  IF delta <> 0 THEN UPDATE hunt_entries SET comments_count = GREATEST(0, comments_count + delta), updated_at = now() WHERE id = target.entry_id; END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION hunt_cast_vote(uuid, uuid, smallint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_set_rating(uuid, uuid, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION consume_hunt_rate_limit(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_publish_entry(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_reorder_media(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_edit_comment(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_delete_comment(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION hunt_update_comment_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hunt_cast_vote(uuid, uuid, smallint, text) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_set_rating(uuid, uuid, smallint) TO service_role;
GRANT EXECUTE ON FUNCTION consume_hunt_rate_limit(text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_publish_entry(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_reorder_media(uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_edit_comment(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_delete_comment(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION hunt_update_comment_status(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION hide_hunt_when_saas_unpublished()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status <> 'published' OR COALESCE(NEW.is_incognito, false) THEN
    UPDATE hunt_entries SET status = 'hidden', updated_at = now() WHERE saas_id = NEW.id AND status = 'published';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION hide_hunt_when_saas_unpublished() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_hide_hunt_when_saas_unpublished ON saas_entries;
CREATE TRIGGER trg_hide_hunt_when_saas_unpublished
AFTER UPDATE OF status, is_incognito ON saas_entries
FOR EACH ROW EXECUTE FUNCTION hide_hunt_when_saas_unpublished();
