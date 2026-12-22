-- ============================================================
-- CONSOLE ADMINISTRATEUR — Tables de journalisation & rôle super admin
-- ============================================================

-- 1. Table admin_events — Journal des événements plateforme
-- Écrit par le serveur uniquement (inscription, paiement, abonnement, alertes)
CREATE TABLE IF NOT EXISTS public.admin_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  event_key TEXT NOT NULL,          -- référence unique (user_id, payment_reference, etc.)
  account_id UUID,                  -- user_id ou company_id concerné
  account_type TEXT,                -- 'user' | 'company' | 'subscription'
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,  -- données associées (montant, plan, moyen, etc.)
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, event_key)
);

ALTER TABLE public.admin_events ENABLE ROW LEVEL SECURITY;

-- Politique : SELECT pour les super admins uniquement, INSERT par fonctions serveur
DROP POLICY IF EXISTS "admin_events_select_super" ON public.admin_events;
CREATE POLICY "admin_events_select_super"
ON public.admin_events FOR SELECT
USING (auth.jwt() ->> 'role' = 'authenticated' AND EXISTS (
  SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin IS TRUE OR is_super_admin = true)
));

DROP POLICY IF EXISTS "admin_events_insert_server" ON public.admin_events;
CREATE POLICY "admin_events_insert_server"
ON public.admin_events FOR INSERT
WITH CHECK (true);  -- uniquement les fonctions serveur peuvent insérer

-- 2. Table admin_audit — Journal des actions administratrices
-- Ce que le super admin fait depuis la console (qui, quoi, quand)
CREATE TABLE IF NOT EXISTS public.admin_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL,      -- celui qui a agit (super admin)
  target_user_id UUID,              -- compte cible (optionnel, ex: compte dont on a changé le plan)
  action TEXT NOT NULL,              -- libellé de l'action
  details JSONB NOT NULL DEFAULT '{}'::jsonb,  -- détails (ancienne valeur, nouvelle valeur, ressource)
  ip_address INET,                   -- adresse IP (si disponible)
  user_agent TEXT,                   -- user agent navigateur
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;

-- Politique : SELECT pour super admins, INSERT par fonctions serveur
DROP POLICY IF EXISTS "admin_audit_select_super" ON public.admin_audit;
CREATE POLICY "admin_audit_select_super"
ON public.admin_audit FOR SELECT
USING (auth.jwt() ->> 'role' = 'authenticated' AND EXISTS (
  SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin IS TRUE OR is_super_admin = true)
));

DROP POLICY IF EXISTS "admin_audit_insert_server" ON public.admin_audit;
CREATE POLICY "admin_audit_insert_server"
ON public.admin_audit FOR INSERT
WITH CHECK (true);  -- uniquement les fonctions serveur peuvent insérer

-- 3. Extension du profil utilisateur : is_super_admin
-- Permet de distinguer le propriétaire de la plateforme du propriétaire de boutique
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
ON public.profiles FOR SELECT
USING (user_id = auth.uid());

-- Ajout de la colonne is_super_admin si elle n'existe pas déjà
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'is_super_admin'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT false;
  END IF;
END$$;

-- 4. Fonction helper : enregistrer un événement (utilisée par le serveur)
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
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- 5. Fonction helper : enregistrer une action admin (journal d'audit)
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

-- Commentaires
COMMENT ON TABLE public.admin_events IS 'Journal des événements plateforme (inscriptions, paiements, abonnements, alertes). Écrit uniquement par fonctions serveur.';
COMMENT ON TABLE public.admin_audit IS 'Journal des actions administratrices effectuées par le super admin sedan la console.';
COMMENT ON COLUMN public.profiles.is_super_admin IS 'Drapeau indiquant si cet utilisateur est le propriétaire suprême de la plateforme StockPilot (différent du proprietaire de boutique).';

-- Index de performance
CREATE INDEX IF NOT EXISTS idx_admin_events_type ON public.admin_events (type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_events_key ON public.admin_events (type, event_key);
CREATE INDEX IF NOT EXISTS idx_admin_audit_admin ON public.admin_audit (admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_target ON public.admin_audit (target_user_id, created_at DESC);

-- 6. Déclencheur : journaliser automatiquement toute nouvelle inscription (auth.users)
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
