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
