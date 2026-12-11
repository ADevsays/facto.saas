-- Migración: puesto y monto pagado ligados a cada token de setup (whop_memberships).
-- NO ejecutar automáticamente. Revisar antes de aplicar.
-- El índice único sobre whop_membership_id falla si ya hay duplicados: revisarlos antes.

BEGIN;

ALTER TABLE public.whop_memberships
  ADD COLUMN IF NOT EXISTS slot integer,
  ADD COLUMN IF NOT EXISTS paid_price numeric;

-- Quitar la restricción única sobre whop_user_id (un comprador puede tener varias compras)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'whop_memberships'
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = t.oid AND a.attnum = c.conkey[1] AND a.attname = 'whop_user_id'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.whop_memberships DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

-- Quitar índices únicos sobre whop_user_id que no sean restricciones
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT i.indexrelid::regclass::text AS idx
    FROM pg_index i
    JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'whop_memberships'
      AND i.indisunique
      AND i.indnatts = 1
      AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid)
      AND i.indkey[0] = (
        SELECT a.attnum FROM pg_attribute a
        WHERE a.attrelid = t.oid AND a.attname = 'whop_user_id'
      )
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %s', r.idx);
  END LOOP;
END $$;

-- Una fila por pago/membresía de Whop
CREATE UNIQUE INDEX IF NOT EXISTS whop_memberships_whop_membership_id_key
  ON public.whop_memberships (whop_membership_id)
  WHERE whop_membership_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS whop_memberships_whop_user_id_idx
  ON public.whop_memberships (whop_user_id);

COMMIT;
