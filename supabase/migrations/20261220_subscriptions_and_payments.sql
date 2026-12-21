-- ============================================================
-- ABONNEMENTS & PAIEMENTS SÉCURISÉS — StockPilot
-- Rattachement de l'abonnement au compte propriétaire (user_id),
-- ce qui permet de gérer plusieurs boutiques (jusqu'à 5 en Business).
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

-- 2. Mise à jour de la table subscriptions (rattachée au compte propriétaire user_id)
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS duration_months INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_code TEXT,
  ADD COLUMN IF NOT EXISTS tx_reference TEXT,
  ADD COLUMN IF NOT EXISTS last_payment_ref TEXT;

ALTER TABLE public.subscriptions
  ALTER COLUMN company_id DROP NOT NULL;

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_plan_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_plan_check
  CHECK (plan IN ('essai', 'starter', 'pro', 'business', 'decouverte', 'professionnel', 'enterprise'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_user_unique
  ON public.subscriptions(user_id)
  WHERE user_id IS NOT NULL;

-- Politique RLS SELECT uniquement (aucune écriture directe depuis le navigateur)
DROP POLICY IF EXISTS "subscriptions_select_member" ON public.subscriptions;
CREATE POLICY "subscriptions_select_member"
  ON public.subscriptions
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR company_id IN (SELECT public.get_user_company_ids())
  );

-- 3. Table des paiements d'abonnement (payments)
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

-- Mise à niveau si la table existait déjà d'une version antérieure
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Mobile Money';

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_duration_months_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_duration_months_check CHECK (duration_months IN (1, 3, 12));

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_method_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_method_check
  CHECK (payment_method IN ('Mobile Money', 'Carte bancaire', 'Autre moyen de paiement'));

CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_session ON public.payments(provider_session_id);
CREATE INDEX IF NOT EXISTS idx_payments_tx ON public.payments(provider_tx_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
CREATE POLICY "payments_select_own"
  ON public.payments
  FOR SELECT
  USING (user_id = auth.uid());

-- 4. Table d'idempotence des webhooks reçus
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  reference TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- 5. Fonction atomique & idempotente d'activation d'abonnement (serveur uniquement)
-- Règles :
--   - Même référence ne peut activer l'abonnement qu'une seule fois.
--   - Renouvellement du même plan encore actif : prolonge à la fin de la période en cours.
--   - Passage à un plan supérieur (upgrade) : démarre une nouvelle période à la date du paiement.
--   - Période de grâce : 7 jours après la date d'échéance.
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
  SELECT * INTO v_payment
  FROM public.payments
  WHERE reference = p_reference
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_found');
  END IF;

  -- Idempotence stricte : un paiement déjà réussi ne ré-active jamais une deuxième fois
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

REVOKE ALL ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;
