-- ========================================================
-- MIGRATION PHASE 16 : MODULE PHARMACIE
-- Version : 20261224_pharmacy_module.sql
-- ========================================================

-- 1. Ajout de champs spécifiques pharmacie à la table products
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS is_pharmacy BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS prescription_required BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS dosage_form TEXT, -- Gélule, Sirop, Injection, etc.
ADD COLUMN IF NOT EXISTS manufacturer TEXT;

-- 2. Table des lots de produits (indispensable pour les péremptions)
CREATE TABLE IF NOT EXISTS public.product_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    lot_number TEXT NOT NULL,
    expiry_date DATE NOT NULL,
    initial_quantity INTEGER NOT NULL DEFAULT 0,
    current_quantity INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(company_id, product_id, lot_number)
);

-- Index pour les recherches de péremption
CREATE INDEX IF NOT EXISTS idx_product_lots_expiry ON public.product_lots (expiry_date);
CREATE INDEX IF NOT EXISTS idx_product_lots_company ON public.product_lots (company_id);

-- 3. Ajout de traçabilité des ordonnances dans les ventes
ALTER TABLE public.sales
ADD COLUMN IF NOT EXISTS prescription_id TEXT,
ADD COLUMN IF NOT EXISTS patient_name TEXT,
ADD COLUMN IF NOT EXISTS doctor_name TEXT;

-- 4. RLS pour les nouveaux éléments
ALTER TABLE public.product_lots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view lots of their company" ON public.product_lots
    FOR SELECT USING (company_id IN (SELECT company_id FROM public.company_memberships WHERE user_id = auth.uid()));

CREATE POLICY "Users can insert lots of their company" ON public.product_lots
    FOR INSERT WITH CHECK (company_id IN (SELECT company_id FROM public.company_memberships WHERE user_id = auth.uid()));

CREATE POLICY "Users can update lots of their company" ON public.product_lots
    FOR UPDATE USING (company_id IN (SELECT company_id FROM public.company_memberships WHERE user_id = auth.uid()));

-- 5. Trigger pour mettre à jour le stock global quand un lot change ?
-- (Optionnel, on peut aussi gérer ça dans la logique applicative via RPC)

-- 6. Vue pour les alertes de péremption
CREATE OR REPLACE VIEW public.v_pharmacy_alerts AS
SELECT
    p.name as product_name,
    l.lot_number,
    l.expiry_date,
    l.current_quantity,
    p.company_id,
    CASE
        WHEN l.expiry_date < CURRENT_DATE THEN 'expired'
        WHEN l.expiry_date < CURRENT_DATE + INTERVAL '30 days' THEN 'urgent'
        WHEN l.expiry_date < CURRENT_DATE + INTERVAL '90 days' THEN 'warning'
        ELSE 'ok'
    END as status
FROM public.product_lots l
JOIN public.products p ON l.product_id = p.id
WHERE l.current_quantity > 0;
