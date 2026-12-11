-- Run after server/db/saas_submission_integrity.sql against a disposable or
-- transaction-safe database. This test writes only inside the outer transaction.

BEGIN;

DO $$
DECLARE
  category_id uuid;
  country_id bigint;
  created_entry public.saas_entries;
  original_name text;
  persisted_name text;
  persisted_category uuid;
  persisted_country bigint;
  test_email text := 'integrity-test-' || txid_current() || '@example.test';
  country_test_email text := 'country-integrity-test-' || txid_current() || '@example.test';
BEGIN
  SELECT id INTO category_id FROM public.categories ORDER BY id LIMIT 1;
  SELECT id INTO country_id FROM public.countries ORDER BY id LIMIT 1;
  IF category_id IS NULL THEN
    RAISE EXCEPTION 'The integrity test needs at least one category';
  END IF;
  IF country_id IS NULL THEN
    RAISE EXCEPTION 'The integrity test needs at least one country';
  END IF;

  BEGIN
    PERFORM public.save_saas_entry_with_relations(
      NULL,
      jsonb_build_object(
        'name', 'Failed relationship create',
        'slug', 'failed-relationship-create-' || txid_current(),
        'website_url', 'https://failed-create-' || txid_current() || '.example.test',
        'founder_email', test_email,
        'is_incognito', false,
        'currency', 'USD',
        'status', 'pending_review',
        'views', 0
      ),
      ARRAY['00000000-0000-0000-0000-000000000001'::uuid],
      NULL
    );
    RAISE EXCEPTION 'Expected a category foreign-key error while creating';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  IF EXISTS (SELECT 1 FROM public.saas_entries WHERE founder_email = test_email) THEN
    RAISE EXCEPTION 'Create left an entry after its category write failed';
  END IF;

  BEGIN
    PERFORM public.save_saas_entry_with_relations(
      NULL,
      jsonb_build_object(
        'name', 'Failed country create',
        'slug', 'failed-country-create-' || txid_current(),
        'website_url', 'https://failed-country-create-' || txid_current() || '.example.test',
        'founder_email', country_test_email,
        'is_incognito', false,
        'currency', 'USD',
        'status', 'pending_review',
        'views', 0
      ),
      ARRAY[category_id],
      9223372036854775807
    );
    RAISE EXCEPTION 'Expected a country foreign-key error while creating';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  IF EXISTS (SELECT 1 FROM public.saas_entries WHERE founder_email = country_test_email) THEN
    RAISE EXCEPTION 'Create left an entry after its country write failed';
  END IF;

  SELECT * INTO created_entry
  FROM public.save_saas_entry_with_relations(
    NULL,
    jsonb_build_object(
      'name', 'Atomic relationship edit',
      'slug', 'atomic-relationship-edit-' || txid_current(),
      'website_url', 'https://atomic-edit-' || txid_current() || '.example.test',
      'founder_email', test_email,
      'is_incognito', false,
      'currency', 'USD',
      'status', 'pending_review',
      'views', 0
    ),
    ARRAY[category_id],
    country_id
  );
  original_name := created_entry.name;

  BEGIN
    PERFORM public.save_saas_entry_with_relations(
      created_entry.id,
      jsonb_build_object('name', 'This update must roll back'),
      ARRAY['00000000-0000-0000-0000-000000000001'::uuid],
      NULL
    );
    RAISE EXCEPTION 'Expected a category foreign-key error while editing';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  SELECT name INTO persisted_name FROM public.saas_entries WHERE id = created_entry.id;
  SELECT category_id INTO persisted_category FROM public.saas_categories WHERE saas_id = created_entry.id;
  IF persisted_name <> original_name OR persisted_category <> category_id THEN
    RAISE EXCEPTION 'Edit left partial entry or relationship changes';
  END IF;

  BEGIN
    PERFORM public.save_saas_entry_with_relations(
      created_entry.id,
      jsonb_build_object('name', 'This country update must roll back'),
      ARRAY[category_id],
      9223372036854775807
    );
    RAISE EXCEPTION 'Expected a country foreign-key error while editing';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  SELECT name INTO persisted_name FROM public.saas_entries WHERE id = created_entry.id;
  SELECT country_id INTO persisted_country FROM public.saas_countries WHERE saas_id = created_entry.id;
  IF persisted_name <> original_name OR persisted_country <> country_id THEN
    RAISE EXCEPTION 'Country edit left partial entry or relationship changes';
  END IF;
END;
$$;

ROLLBACK;
