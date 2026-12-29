-- ============================================================
-- SUPPRESSION DE LA PÉRIODE DE GRÂCE — StockPilot
-- À exécuter dans Supabase Dashboard > SQL Editor (recommandé)
-- Note : le serveur et l'application ignorent déjà grace_until immédiatement.
-- ============================================================

-- 1. Mettre à jour les abonnements existants pour aligner grace_until sur la date de fin
UPDATE public.subscriptions
SET grace_until = current_period_ends_at
WHERE current_period_ends_at IS NOT NULL
  AND (grace_until IS NULL OR grace_until > current_period_ends_at);

-- 2. Mettre à jour la fonction d'activation : plus aucune période de grâce (+0 jour)
CREATE OR REPLACE FUNCTION public.activate_subscription_from_payment(
  p_reference TEXT,
  p_provider_tx_id TEXT DEFAULT '',
  p_charged_amount NUMERIC DEFAULT NULL,
  p_net_amount NUMERIC DEFAULT NULL,
  p_currency TEXT DEFAULT 'XOF'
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

  IF v_payment.status = 'reussi' THEN
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE user_id = v_payment.user_id
       OR (v_payment.company_id IS NOT NULL AND company_id = v_payment.company_id)
    ORDER BY updated_at DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', true,
      'already_activated', true,
      'plan', v_payment.plan,
      'duration_months', v_payment.duration_months,
      'current_period_ends_at', v_sub.current_period_ends_at,
      'grace_until', v_sub.current_period_ends_at
    );
  END IF;

  IF p_currency IS NOT NULL AND UPPER(p_currency) <> UPPER(v_payment.currency) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'currency_mismatch');
  END IF;

  IF p_charged_amount IS NOT NULL AND p_charged_amount < v_payment.expected_amount THEN
    RETURN jsonb_build_object('ok', false, 'error', 'amount_mismatch');
  END IF;

  UPDATE public.payments
  SET
    status = 'reussi',
    provider_tx_id = COALESCE(NULLIF(p_provider_tx_id, ''), provider_tx_id),
    charged_amount = COALESCE(p_charged_amount, expected_amount),
    net_amount = COALESCE(p_net_amount, charged_amount, expected_amount),
    paid_at = COALESCE(paid_at, now()),
    verified_at = now(),
    updated_at = now()
  WHERE id = v_payment.id;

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
  v_grace_end := v_period_end; -- Aucune période de grâce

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
