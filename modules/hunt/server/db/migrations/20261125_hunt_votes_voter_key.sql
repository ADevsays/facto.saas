-- Hunt · un voto activo por dispositivo y startup.
-- voter_key = HMAC-SHA256(IP pública + huella del navegador) calculado en el servidor (ver voter-key.service.ts).
-- Idempotente. No cambia contadores ni borra votos existentes: los votos antiguos quedan con voter_key NULL.
-- Orden de despliegue: aplicar esta migración ANTES de desplegar el código que envía p_voter_key.

BEGIN;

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

REVOKE ALL ON FUNCTION hunt_cast_vote(uuid, uuid, smallint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hunt_cast_vote(uuid, uuid, smallint, text) TO service_role;

COMMIT;
