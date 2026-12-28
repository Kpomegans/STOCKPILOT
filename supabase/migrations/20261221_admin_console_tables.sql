-- ============================================================
-- CONSOLE ADMINISTRATEUR — Tables de journalisation, rôle super admin & droits serveur
-- À exécuter dans : Supabase Dashboard > SQL Editor > New query
-- Projet : vdxztgrzzuatksbacgny
-- ============================================================

-- 1. Table admin_events — Journal des événements plateforme
-- Écrit uniquement par le serveur (service_role) ou déclencheurs SECURITY DEFINER
CREATE TABLE IF NOT EXISTS public.admin_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  event_key TEXT NOT NULL,          -- référence unique (user_id, payment_reference, etc.)
  account_id UUID,                  -- user_id ou company_id concerné
  account_type TEXT,                -- 'user' | 'company' | 'subscription'
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, event_key)
);

ALTER TABLE public.admin_events ENABLE ROW LEVEL SECURITY;

-- 2. Table admin_audit — Journal des actions administratrices
CREATE TABLE IF NOT EXISTS public.admin_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL,
  target_user_id UUID,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;

-- 3. Colonne is_super_admin sur public.profiles (clé primaire = id, PAS user_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'is_super_admin'
  ) THEN
    ALTER TABLE public.profiles
      ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT false;
  END IF;
END$$;

-- Correction politique SELECT sur profiles (id = auth.uid(), et non user_id)
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
ON public.profiles FOR SELECT
USING (id = auth.uid());

-- Empêcher tout utilisateur standard de s'auto-attribuer is_super_admin via profiles_update_own
-- (SECURITY INVOKER volontaire pour vérifier le vrai rôle appelant)
CREATE OR REPLACE FUNCTION public.protect_profile_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Modification de is_super_admin interdite.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_super_admin ON public.profiles;
CREATE TRIGGER trg_protect_profile_super_admin
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_profile_super_admin();

-- 4. Politiques RLS strictes sur admin_events et admin_audit
-- Lecture : super admins uniquement. Aucune écriture autorisée depuis anon/authenticated.
DROP POLICY IF EXISTS "admin_events_select_super" ON public.admin_events;
CREATE POLICY "admin_events_select_super"
ON public.admin_events FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_super_admin = true
  )
);

DROP POLICY IF EXISTS "admin_events_insert_server" ON public.admin_events;

DROP POLICY IF EXISTS "admin_audit_select_super" ON public.admin_audit;
CREATE POLICY "admin_audit_select_super"
ON public.admin_audit FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_super_admin = true
  )
);

DROP POLICY IF EXISTS "admin_audit_insert_server" ON public.admin_audit;

-- 5. Droits PostgreSQL explicites (corrige les erreurs 42501 permission denied avec la clé service_role)
REVOKE INSERT, UPDATE, DELETE ON public.admin_events FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.admin_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_events, public.admin_audit TO authenticated;
GRANT ALL ON public.admin_events, public.admin_audit TO service_role;
GRANT SELECT ON public.profiles, public.companies, public.company_memberships, public.stores, public.products, public.sales, public.subscriptions, public.payments TO service_role;

-- 6. Fonctions helper serveur (exécutables uniquement par service_role)
CREATE OR REPLACE FUNCTION public.log_admin_event(
  p_type TEXT,
  p_event_key TEXT,
  p_account_id UUID,
  p_account_type TEXT,
  p_detail JSONB,
  p_severity TEXT DEFAULT 'info'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.admin_events (type, event_key, account_id, account_type, detail, severity)
  VALUES (p_type, p_event_key, p_account_id, p_account_type, COALESCE(p_detail, '{}'::jsonb), p_severity)
  ON CONFLICT (type, event_key) DO NOTHING
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_admin_event(TEXT, TEXT, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_admin_event(TEXT, TEXT, UUID, TEXT, JSONB, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_admin_user_id UUID,
  p_target_user_id UUID,
  p_action TEXT,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.admin_audit (admin_user_id, target_user_id, action, details, ip_address, user_agent)
  VALUES (p_admin_user_id, p_target_user_id, p_action, COALESCE(p_details, '{}'::jsonb), NULL, NULL)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_admin_action(UUID, UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_admin_action(UUID, UUID, TEXT, JSONB) TO service_role;

-- 7. Index de performance
CREATE INDEX IF NOT EXISTS idx_admin_events_type ON public.admin_events (type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_events_key ON public.admin_events (type, event_key);
CREATE INDEX IF NOT EXISTS idx_admin_audit_admin ON public.admin_audit (admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_target ON public.admin_audit (target_user_id, created_at DESC);

-- 8. Déclencheur : journaliser automatiquement toute nouvelle inscription (auth.users)
CREATE OR REPLACE FUNCTION public.log_new_user_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.admin_events (type, event_key, account_id, account_type, detail, severity)
  VALUES (
    'inscription',
    'user_' || NEW.id,
    NEW.id,
    'user',
    jsonb_build_object(
      'email', NEW.email,
      'created_at', NEW.created_at,
      'raw_user_meta_data', COALESCE(NEW.raw_user_meta_data, '{}'::jsonb)
    ),
    'info'
  )
  ON CONFLICT (type, event_key) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_new_user_signup ON auth.users;
CREATE TRIGGER trg_log_new_user_signup
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.log_new_user_signup();

-- 9. Rattrapage des profils manquants & activation du super administrateur propriétaire
INSERT INTO public.profiles (id, full_name, email, is_super_admin)
SELECT
  u.id,
  COALESCE(
    NULLIF(u.raw_user_meta_data->>'full_name', ''),
    NULLIF(u.raw_user_meta_data->>'name', ''),
    split_part(COALESCE(u.email, u.id::text), '@', 1)
  ),
  COALESCE(u.email, u.id::text || '@stockpilot.local'),
  false
FROM auth.users u
ON CONFLICT DO NOTHING;

-- Définir le compte propriétaire de la plateforme (is_super_admin = true)
UPDATE public.profiles
SET is_super_admin = true
WHERE id = (SELECT id FROM auth.users WHERE email = 'kpomegans561@gmail.com');

-- Synchroniser également app_metadata (modifiable uniquement côté serveur)
UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"is_super_admin": true}'::jsonb
WHERE email = 'kpomegans561@gmail.com';

-- Journaliser les utilisateurs existants dans admin_events (idempotent)
INSERT INTO public.admin_events (type, event_key, account_id, account_type, detail, severity, created_at)
SELECT
  'inscription',
  'user_' || u.id,
  u.id,
  'user',
  jsonb_build_object(
    'email', u.email,
    'created_at', u.created_at,
    'raw_user_meta_data', COALESCE(u.raw_user_meta_data, '{}'::jsonb)
  ),
  'info',
  u.created_at
FROM auth.users u
ON CONFLICT (type, event_key) DO NOTHING;

-- 10. Commentaires
COMMENT ON TABLE public.admin_events IS 'Journal des événements plateforme (inscriptions, paiements, abonnements, alertes). Écrit uniquement par le serveur.';
COMMENT ON TABLE public.admin_audit IS 'Journal des actions administratrices effectuées par le super admin depuis la console.';
COMMENT ON COLUMN public.profiles.is_super_admin IS 'Indique si cet utilisateur est le propriétaire de la plateforme StockPilot.';

-- Forcer le rechargement du cache PostgREST
NOTIFY pgrst, 'reload schema';

-- Vérification finale
SELECT id, email, full_name, is_super_admin
FROM public.profiles
WHERE email = 'kpomegans561@gmail.com';
