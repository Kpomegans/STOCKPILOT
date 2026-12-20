-- ============================================================
-- ABONNEMENTS & PAIEMENTS SÉCURISÉS — StockPilot
-- À exécuter dans Supabase Dashboard > SQL Editor
-- ============================================================

-- 1. Mise à jour de la table subscriptions
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS duration_months INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ,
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

-- Politique RLS SELECT sur subscriptions (jamais d'écriture directe depuis le navigateur)
DROP POLICY IF EXISTS "subscriptions_select_member" ON public.subscriptions;
CREATE POLICY "subscriptions_select_member"
  ON public.subscriptions
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR company_id IN (SELECT public.get_user_company_ids())
  );

-- 2. Table des paiements d'abonnement (payments)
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
  duration_months INTEGER NOT NULL CHECK (duration_months IN (1, 3, 6, 12)),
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

CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_session ON public.payments(provider_session_id);
CREATE INDEX IF NOT EXISTS idx_payments_tx ON public.payments(provider_tx_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
CREATE POLICY "payments_select_own"
  ON public.payments
  FOR SELECT
  USING (user_id = auth.uid());

-- 3. Table d'idempotence des webhooks reçus
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  reference TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- 4. Fonction atomique & idempotente d'activation d'abonnement (serveur uniquement)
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

  -- Verrouiller ou créer l'abonnement correspondant
  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = v_payment.user_id
     OR (v_payment.company_id IS NOT NULL AND company_id = v_payment.company_id)
  ORDER BY updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_sub.status = 'actif' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now() THEN
    -- Renouvellement ou changement de plan : la nouvelle durée s'ajoute à la fin de la période en cours
    v_base_start := v_sub.current_period_ends_at;
  ELSE
    v_base_start := now();
  END IF;

  v_period_end := v_base_start + make_interval(months => v_payment.duration_months);
  v_grace_end := v_period_end + interval '5 days';

  IF FOUND THEN
    UPDATE public.subscriptions
    SET
      user_id = COALESCE(user_id, v_payment.user_id),
      company_id = COALESCE(company_id, v_payment.company_id),
      company_name = COALESCE(NULLIF(v_payment.company_name, ''), company_name),
      plan = v_payment.plan,
      status = 'actif',
      duration_months = v_payment.duration_months,
      current_period_ends_at = v_period_end,
      grace_until = v_grace_end,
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
      current_period_ends_at,
      grace_until,
      last_payment_ref
    ) VALUES (
      v_payment.user_id,
      v_payment.company_id,
      v_payment.company_name,
      v_payment.plan,
      'actif',
      v_payment.duration_months,
      v_period_end,
      v_grace_end,
      v_payment.reference
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'already_activated', false,
    'plan', v_payment.plan,
    'duration_months', v_payment.duration_months,
    'current_period_ends_at', v_period_end,
    'grace_until', v_grace_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.activate_subscription_from_payment(TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;
