-- ============================================================
-- CRÉATION DES TABLES PAIEMENT & ABONNEMENT StockPilot
-- À exécuter dans Supabase Dashboard > SQL Editor
-- ============================================================

-- 1. Table officielle des formules (plans)
CREATE TABLE IF NOT EXISTS public.plans (
  id TEXT PRIMARY KEY CHECK (id IN ('starter', 'pro', 'business')),
  name TEXT NOT NULL,
  monthly_price INTEGER NOT NULL CHECK (monthly_price > 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  max_shops INTEGER NOT NULL DEFAULT 1,
  max_users INTEGER,
  max_products INTEGER,
  report_days INTEGER NOT NULL DEFAULT 7,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  recommended BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.plans (id, name, monthly_price, currency, max_shops, max_users, max_products, report_days, features, recommended)
VALUES
  (
    'starter',
    'Starter',
    3000,
    'XOF',
    1,
    1,
    100,
    7,
    '{"unlimitedSales":true,"dailyClosure":true,"multiUsers":false,"barcodeScanner":false,"stockAlerts":false,"clientBook":false,"reports30d":false,"profitMargins":false,"multiShops":false,"roleDelegation":false,"exportExcelPdf":false,"priorityWhatsappSupport":false}'::jsonb,
    false
  ),
  (
    'pro',
    'Pro',
    5000,
    'XOF',
    1,
    3,
    NULL,
    30,
    '{"unlimitedSales":true,"dailyClosure":true,"multiUsers":true,"barcodeScanner":true,"stockAlerts":true,"clientBook":true,"reports30d":true,"profitMargins":true,"multiShops":false,"roleDelegation":false,"exportExcelPdf":false,"priorityWhatsappSupport":false}'::jsonb,
    true
  ),
  (
    'business',
    'Business',
    15000,
    'XOF',
    5,
    NULL,
    NULL,
    365,
    '{"unlimitedSales":true,"dailyClosure":true,"multiUsers":true,"barcodeScanner":true,"stockAlerts":true,"clientBook":true,"reports30d":true,"profitMargins":true,"multiShops":true,"roleDelegation":true,"exportExcelPdf":true,"priorityWhatsappSupport":true}'::jsonb,
    false
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  monthly_price = EXCLUDED.monthly_price,
  max_shops = EXCLUDED.max_shops,
  max_users = EXCLUDED.max_users,
  max_products = EXCLUDED.max_products,
  report_days = EXCLUDED.report_days,
  features = EXCLUDED.features,
  recommended = EXCLUDED.recommended;

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "plans_select_all" ON public.plans;
CREATE POLICY "plans_select_all" ON public.plans FOR SELECT USING (true);

-- 2. Table des abonnements (attachée à une entreprise)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id), -- Optionnel, pour historique
  company_name TEXT,
  plan TEXT NOT NULL DEFAULT 'starter' CHECK (plan IN ('starter', 'pro', 'business', 'essai', 'decouverte', 'professionnel', 'enterprise')),
  duration_months INTEGER NOT NULL DEFAULT 1,
  starts_at TIMESTAMPTZ DEFAULT now(),
  current_period_ends_at TIMESTAMPTZ,
  grace_until TIMESTAMPTZ,
  referral_code TEXT,
  tx_reference TEXT,
  last_payment_ref TEXT,
  status TEXT NOT NULL DEFAULT 'essai' CHECK (status IN ('essai', 'actif', 'suspendu', 'cancelé', 'expire', 'en_attente', 'annule')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Si la table existait déjà, on la migre proprement (migration complète)
DO $$
BEGIN
  -- Ajout des colonnes si absentes
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='user_id') THEN
    ALTER TABLE public.subscriptions ADD COLUMN user_id UUID REFERENCES auth.users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='company_name') THEN
    ALTER TABLE public.subscriptions ADD COLUMN company_name TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='duration_months') THEN
    ALTER TABLE public.subscriptions ADD COLUMN duration_months INTEGER NOT NULL DEFAULT 1;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='starts_at') THEN
    ALTER TABLE public.subscriptions ADD COLUMN starts_at TIMESTAMPTZ DEFAULT now();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='grace_until') THEN
    ALTER TABLE public.subscriptions ADD COLUMN grace_until TIMESTAMPTZ;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='referral_code') THEN
    ALTER TABLE public.subscriptions ADD COLUMN referral_code TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='tx_reference') THEN
    ALTER TABLE public.subscriptions ADD COLUMN tx_reference TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='last_payment_ref') THEN
    ALTER TABLE public.subscriptions ADD COLUMN last_payment_ref TEXT;
  END IF;
  -- Mettre à jour la contrainte CHECK sur 'plan' pour inclure starter et pro
  ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_check;
  ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_plan_check
    CHECK (plan IN ('starter', 'pro', 'business', 'essai', 'decouverte', 'professionnel', 'enterprise'));
  -- Mettre à jour la contrainte CHECK sur 'status'
  ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
  ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_status_check
    CHECK (status IN ('essai', 'actif', 'suspendu', 'cancelé', 'expire', 'en_attente', 'annule'));
END $$;

-- Politique RLS : les utilisateurs ne voient que leurs propres abonnements
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own"
  ON public.subscriptions
  FOR SELECT
  USING (user_id = auth.uid());

-- 3. Table des paiements d'abonnement
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'reel' CHECK (provider IN ('reel', 'simulation')),
  provider_session_id TEXT,
  provider_tx_id TEXT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  company_name TEXT,
  plan TEXT NOT NULL CHECK (plan IN ('starter', 'pro', 'business')),
  duration_months INTEGER NOT NULL CHECK (duration_months IN (1, 3, 12)),
  payment_method TEXT NOT NULL DEFAULT 'Mobile Money'
    CHECK (payment_method IN ('Mobile Money', 'Carte bancaire', 'Autre moyen de paiement')),
  expected_amount NUMERIC(12, 2) NOT NULL CHECK (expected_amount > 0),
  charged_amount NUMERIC(12, 2),
  net_amount NUMERIC(12, 2),
  currency TEXT NOT NULL DEFAULT 'XOF',
  status TEXT NOT NULL DEFAULT 'en_attente'
    CHECK (status IN ('en_attente', 'reussi', 'echoue', 'annule', 'expire')),
  checkout_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  paid_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
CREATE POLICY "payments_select_own"
  ON public.payments
  FOR SELECT
  USING (user_id = auth.uid());

-- Index de performance
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_session ON public.payments(provider_session_id);
CREATE INDEX IF NOT EXISTS idx_payments_tx ON public.payments(provider_tx_id);

-- 4. Table d'idempotence des webhooks reçus
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  reference TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_events_select_own" ON public.payment_webhook_events;
CREATE POLICY "webhook_events_select_own"
  ON public.payment_webhook_events
  FOR SELECT
  USING (true);

-- Permissions PostgreSQL Supabase pour API et Service Role
GRANT ALL ON public.plans TO service_role, postgres;
GRANT SELECT ON public.plans TO authenticated, anon;

GRANT ALL ON public.subscriptions TO service_role, postgres;
GRANT SELECT, INSERT, UPDATE ON public.subscriptions TO authenticated;

GRANT ALL ON public.payments TO service_role, postgres;
GRANT SELECT, INSERT, UPDATE ON public.payments TO authenticated;

GRANT ALL ON public.payment_webhook_events TO service_role, postgres;

-- 5. Fonction atomique & idempotente d'activation d'abonnement (serveur uniquement)
-- Cette fonction :
--   - Vérifie qu'un paiement avec cette référence n'a pas déjà été traité
--   - Valide le montant et la devise
--   - Marque le paiement comme réussi
--   - Crée ou renouvelle l'abonnement de manière atomique
--   - Accorde 7 jours de grâce après la période payée
CREATE OR REPLACE FUNCTION public.activate_subscription_from_payment(
  p_reference TEXT,
  p_provider_tx_id TEXT,
  p_charged_amount NUMERIC,
  p_net_amount NUMERIC,
  p_currency TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_base_start TIMESTAMPTZ;
  v_period_end TIMESTAMPTZ;
  v_grace_end TIMESTAMPTZ;
  v_old_rank INTEGER := 0;
  v_new_rank INTEGER := 0;
BEGIN
  -- Récupérer le paiement existant
  SELECT * INTO v_payment
  FROM public.payments
  WHERE reference = p_reference
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_found');
  END IF;

  -- Idempotence : si le paiement est déjà réussi, ne rien réécrire
  IF v_payment.status = 'reussi' THEN
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE user_id = v_payment.user_id
       OR (v_payment.company_id IS NOT NULL AND company_id = v_payment.company_id)
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', true,
      'already_activated', true,
      'plan', v_payment.plan,
      'starts_at', v_sub.starts_at,
      'current_period_ends_at', v_sub.current_period_ends_at,
      'grace_until', v_sub.grace_until
    );
  END IF;

  -- Contrôle montant et devise attendus
  IF UPPER(COALESCE(p_currency, '')) <> UPPER(v_payment.currency) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'currency_mismatch');
  END IF;

  IF p_net_amount IS NOT NULL AND p_net_amount < v_payment.expected_amount THEN
    RETURN jsonb_build_object('ok', false, 'error', 'amount_mismatch');
  END IF;

  -- Marquer le paiement comme réussi
  UPDATE public.payments
  SET
    status = 'reussi',
    provider_tx_id = COALESCE(NULLIF(p_provider_tx_id, ''), provider_tx_id),
    charged_amount = COALESCE(p_charged_amount, expected_amount),
    net_amount = COALESCE(p_net_amount, expected_amount),
    paid_at = COALESCE(paid_at, now()),
    verified_at = now(),
    updated_at = now()
  WHERE id = v_payment.id;

  -- Verrouiller ou créer l'abonnement rattaché au compte propriétaire
  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = v_payment.user_id
     OR (v_payment.company_id IS NOT NULL AND company_id = v_payment.company_id)
  ORDER BY updated_at DESC
  LIMIT 1
  FOR UPDATE;

  v_new_rank := CASE v_payment.plan
    WHEN 'starter' THEN 1
    WHEN 'pro' THEN 2
    WHEN 'business' THEN 3
    ELSE 0
  END;

  IF FOUND THEN
    v_old_rank := CASE v_sub.plan
      WHEN 'starter' THEN 1
      WHEN 'pro' THEN 2
      WHEN 'business' THEN 3
      ELSE 0
    END;
  END IF;

  -- Si renouvellement du même plan encore actif : ajouter à la fin de l'ancienne période.
  -- Si passage à un plan supérieur (upgrade) : démarrer une nouvelle période immédiatement.
  IF FOUND
     AND v_sub.status = 'actif'
     AND v_sub.current_period_ends_at IS NOT NULL
     AND v_sub.current_period_ends_at > now()
     AND v_new_rank <= v_old_rank THEN
    v_base_start := v_sub.current_period_ends_at;
  ELSE
    v_base_start := now();
  END IF;

  v_period_end := v_base_start + make_interval(months => v_payment.duration_months);
  v_grace_end := v_period_end + interval '7 days';

  IF FOUND THEN
    UPDATE public.subscriptions
    SET
      user_id = COALESCE(user_id, v_payment.user_id),
      company_id = COALESCE(company_id, v_payment.company_id),
      company_name = COALESCE(NULLIF(v_payment.company_name, ''), company_name),
      plan = v_payment.plan,
      status = 'actif',
      duration_months = v_payment.duration_months,
      starts_at = CASE WHEN v_base_start > now() THEN COALESCE(starts_at, now()) ELSE now() END,
      current_period_ends_at = v_period_end,
      grace_until = v_grace_end,
      tx_reference = COALESCE(NULLIF(p_provider_tx_id, ''), v_payment.reference),
      last_payment_ref = v_payment.reference,
      updated_at = now()
    WHERE id = v_sub.id;
  ELSE
    INSERT INTO public.subscriptions (
      user_id,
      company_id,
      company_name,
      plan,
      status,
      duration_months,
      starts_at,
      current_period_ends_at,
      grace_until,
      tx_reference,
      last_payment_ref
    ) VALUES (
      v_payment.user_id,
      v_payment.company_id,
      v_payment.company_name,
      v_payment.plan,
      'actif',
      v_payment.duration_months,
      now(),
      v_period_end,
      v_grace_end,
      COALESCE(NULLIF(p_provider_tx_id, ''), v_payment.reference),
      v_payment.reference
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'already_activated', false,
    'plan', v_payment.plan,
    'duration_months', v_payment.duration_months,
    'starts_at', now(),
    'current_period_ends_at', v_period_end,
    'grace_until', v_grace_end
  );
END;
$$;

-- Sécurité : n'autoriser que la clé service role à exécuter cette fonction
REVOKE ALL ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;