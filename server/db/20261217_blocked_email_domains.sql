-- Dominios de correo vetados para el alta de startups (anti-spam).
-- Se consultan desde modules/add-saas/server/services/submission-guard.ts con service_role.
CREATE TABLE IF NOT EXISTS blocked_email_domains (
  domain      text PRIMARY KEY CHECK (domain = lower(domain)),
  reason      text NOT NULL DEFAULT 'manual',
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE blocked_email_domains ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE blocked_email_domains TO service_role;

INSERT INTO blocked_email_domains (domain, reason)
VALUES ('thereisnomoat.fyi', 'manual')
ON CONFLICT (domain) DO NOTHING;

-- Veto automático con caducidad: un tercero no puede vetar para siempre el dominio de otra empresa.
-- reason 'manual' -> expires_at NULL (permanente); reason 'auto' -> expires_at obligatorio (7 días).
ALTER TABLE blocked_email_domains ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE blocked_email_domains DROP CONSTRAINT IF EXISTS blocked_email_domains_auto_expires;
ALTER TABLE blocked_email_domains ADD CONSTRAINT blocked_email_domains_auto_expires CHECK (reason <> 'auto' OR expires_at IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_blocked_email_domains_expires ON blocked_email_domains (expires_at);

-- Red de seguridad en la BD: cualquier alta con correo de un dominio vetado (o subdominio, o con punto final)
-- aborta el INSERT, aunque el código desplegado no tenga el guard. El endpoint falla antes de enviar
-- ningún correo (bienvenida ni aviso al admin), así que no se gastan envíos de Brevo ni se guarda nada.
CREATE OR REPLACE FUNCTION saas_entries_reject_blocked_domain()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE email_domain text;
BEGIN
  email_domain := rtrim(lower(btrim(split_part(COALESCE(NEW.founder_email, ''), '@', 2))), '.');
  IF email_domain <> '' AND EXISTS (
    SELECT 1 FROM blocked_email_domains b
    WHERE (b.expires_at IS NULL OR b.expires_at > now())
      AND (email_domain = b.domain OR email_domain LIKE '%.' || b.domain)
  ) THEN
    RAISE EXCEPTION 'submission rejected' USING ERRCODE = 'P0403';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION saas_entries_reject_blocked_domain() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_saas_entries_reject_blocked_domain ON saas_entries;
CREATE TRIGGER trg_saas_entries_reject_blocked_domain
  BEFORE INSERT ON saas_entries
  FOR EACH ROW EXECUTE FUNCTION saas_entries_reject_blocked_domain();
