-- Publicar en Hunt sin capturas: las capturas pasan a ser opcionales (0 a 8).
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
  IF media_count > 8 THEN RAISE EXCEPTION 'startup_not_publishable'; END IF;
  UPDATE hunt_entries SET status = 'published',
    launch_date = COALESCE(launch_date, (now() AT TIME ZONE 'America/Bogota')::date),
    launched_at = COALESCE(launched_at, now()), updated_at = now()
    WHERE id = p_entry_id RETURNING * INTO current_entry;
  RETURN current_entry;
END $$;
