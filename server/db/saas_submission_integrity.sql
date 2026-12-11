-- Apply this migration before deploying the matching add-SaaS application code.
-- The preflight snapshot in .migration-work contained no duplicate public slugs
-- or canonical URLs when this migration was prepared.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS saas_entries_public_slug_unique_idx
  ON public.saas_entries (slug)
  WHERE slug IS NOT NULL AND is_incognito = false;

CREATE UNIQUE INDEX IF NOT EXISTS saas_entries_public_website_url_unique_idx
  ON public.saas_entries ((lower(rtrim(website_url, '/'))))
  WHERE website_url IS NOT NULL AND is_incognito = false;

CREATE OR REPLACE FUNCTION public.save_saas_entry_with_relations(
  p_entry_id uuid,
  p_payload jsonb,
  p_category_ids uuid[],
  p_country_id bigint DEFAULT NULL
)
RETURNS public.saas_entries
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  saved_entry public.saas_entries;
BEGIN
  IF coalesce(array_length(p_category_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'At least one category is required' USING ERRCODE = '22023';
  END IF;

  IF p_entry_id IS NULL THEN
    INSERT INTO public.saas_entries (
      name, slug, logo_url, website_url, founder_name, founder_email,
      startup_type, is_incognito, mrr, revenue, currency, provider_id,
      provider_key_encrypted, status, views, published_at
    ) VALUES (
      p_payload->>'name',
      p_payload->>'slug',
      p_payload->>'logo_url',
      p_payload->>'website_url',
      p_payload->>'founder_name',
      p_payload->>'founder_email',
      p_payload->>'startup_type',
      coalesce((p_payload->>'is_incognito')::boolean, false),
      (p_payload->>'mrr')::numeric,
      (p_payload->>'revenue')::numeric,
      coalesce(p_payload->>'currency', 'USD'),
      (p_payload->>'provider_id')::uuid,
      p_payload->>'provider_key_encrypted',
      coalesce(p_payload->>'status', 'pending_review'),
      coalesce((p_payload->>'views')::bigint, 0),
      coalesce((p_payload->>'published_at')::timestamptz, now())
    )
    RETURNING * INTO saved_entry;
  ELSE
    UPDATE public.saas_entries
    SET
      name = CASE WHEN p_payload ? 'name' THEN p_payload->>'name' ELSE name END,
      slug = CASE WHEN p_payload ? 'slug' THEN p_payload->>'slug' ELSE slug END,
      logo_url = CASE WHEN p_payload ? 'logo_url' THEN p_payload->>'logo_url' ELSE logo_url END,
      website_url = CASE WHEN p_payload ? 'website_url' THEN p_payload->>'website_url' ELSE website_url END,
      founder_name = CASE WHEN p_payload ? 'founder_name' THEN p_payload->>'founder_name' ELSE founder_name END,
      founder_email = CASE WHEN p_payload ? 'founder_email' THEN p_payload->>'founder_email' ELSE founder_email END,
      startup_type = CASE WHEN p_payload ? 'startup_type' THEN p_payload->>'startup_type' ELSE startup_type END,
      is_incognito = CASE WHEN p_payload ? 'is_incognito' THEN (p_payload->>'is_incognito')::boolean ELSE is_incognito END,
      mrr = CASE WHEN p_payload ? 'mrr' THEN (p_payload->>'mrr')::numeric ELSE mrr END,
      revenue = CASE WHEN p_payload ? 'revenue' THEN (p_payload->>'revenue')::numeric ELSE revenue END,
      currency = CASE WHEN p_payload ? 'currency' THEN p_payload->>'currency' ELSE currency END,
      provider_id = CASE WHEN p_payload ? 'provider_id' THEN (p_payload->>'provider_id')::uuid ELSE provider_id END,
      provider_key_encrypted = CASE WHEN p_payload ? 'provider_key_encrypted' THEN p_payload->>'provider_key_encrypted' ELSE provider_key_encrypted END,
      status = CASE WHEN p_payload ? 'status' THEN p_payload->>'status' ELSE status END,
      published_at = CASE WHEN p_payload ? 'published_at' THEN (p_payload->>'published_at')::timestamptz ELSE published_at END
    WHERE id = p_entry_id
    RETURNING * INTO saved_entry;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Startup not found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  DELETE FROM public.saas_categories WHERE saas_id = saved_entry.id;
  INSERT INTO public.saas_categories (saas_id, category_id)
  SELECT saved_entry.id, category_id
  FROM unnest(p_category_ids) AS category_id;

  DELETE FROM public.saas_countries WHERE saas_id = saved_entry.id;
  IF p_country_id IS NOT NULL THEN
    INSERT INTO public.saas_countries (saas_id, country_id)
    VALUES (saved_entry.id, p_country_id);
  END IF;

  RETURN saved_entry;
END;
$$;

REVOKE ALL ON FUNCTION public.save_saas_entry_with_relations(uuid, jsonb, uuid[], bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_saas_entry_with_relations(uuid, jsonb, uuid[], bigint) TO service_role;

COMMIT;
