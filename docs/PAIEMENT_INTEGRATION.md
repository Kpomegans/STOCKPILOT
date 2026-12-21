# Guide d'intégration du paiement réel — StockPilot

## 1. Architecture en place

- **Configuration unique des plans & limites** : `plans.config.js`
  - **Starter** (`3 000 FCFA/mois`) : 1 boutique, 1 utilisateur (Admin seul), 100 produits max, ventes illimitées, clôture de journée, rapports sur 7 jours.
  - **Pro** (`5 000 FCFA/mois`, recommandé) : 1 boutique, 3 utilisateurs (Caissier & Gestionnaire), produits illimités, scanner de codes-barres, alertes de stock, carnet clients, rapports sur 30 jours avec marges.
  - **Business** (`15 000 FCFA/mois`) : jusqu'à 5 boutiques, utilisateurs illimités, délégation des droits, rapports complets avec export Excel/PDF, support WhatsApp prioritaire.
  - **Durées** : Mensuel (`×1`), Trimestriel (`-5 %`), Annuel (`2 mois offerts`, `×10`).
  - **Essai gratuit** : 30 jours avec fonctionnalités Business complètes, puis **7 jours de grâce**, puis **mode lecture seule** (consultation et export toujours disponibles).
- **Helper central de gating (client + serveur)** :
  - Client : `src/lib/subscriptionGate.js` (`canUse`, `checkLimit`, `validatePlanDowngrade`)
  - Serveur : `api/_payments/gate.js` + `api/subscription/validate-action.js`
- **Backend de paiement réel (aucune simulation)** :
  - `api/_payments/index.js` : contrôle strict des variables serveur (`assertPaymentServerConfigured`) et activation unique idempotente `activateSubscription(admin, { payment, verification })` → appelle la fonction SQL atomique `public.activate_subscription_from_payment`.
  - `api/_payments/providers/gateway.js` : création de session de paiement en FCFA (`XOF`), vérification du statut réel, et authentification des webhooks (HMAC-SHA256 sur corps brut + tolérance horodatage 300 s).
  - `api/payments/create.js`, `api/payments/verify.js`, `api/payments/webhook.js` (avec corrélation automatique de session), et `api/payments/health.js` (diagnostic non sensible).

---

## 2. Variables d'environnement requises sur Vercel (Settings → Environment Variables)

```env
PAYMENT_PROVIDER=reel
PAYMENT_API_URL=https://api.saspay.me/api/v1
PAYMENT_API_KEY=<votre_cle_secrete_serveur>
PAYMENT_WEBHOOK_SECRET=<secret_webhook_tableau_de_bord>
APP_URL=https://stock-pilot-six-sand.vercel.app
SUPABASE_SERVICE_ROLE_KEY=<cle_service_role_supabase>
```

- **URL de notification (webhook)** à enregistrer dans le tableau de bord du fournisseur :
  `https://stock-pilot-six-sand.vercel.app/api/payments/webhook`
  Événements : `transaction.success`, `transaction.failed`, `transaction.cancelled`, `webhook.test`.
- **URL de retour client** (envoyée automatiquement par le serveur) :
  `https://stock-pilot-six-sand.vercel.app/?payment_ref=<reference>`

---

## 3. Base de données (Supabase)

Exécutez le script SQL dans **Supabase Dashboard → SQL Editor** :
- `supabase/migrations/20261220_subscriptions_and_payments.sql`
  - Table `public.plans`
  - Table `public.subscriptions` rattachée au compte propriétaire (`user_id`), avec `starts_at`, `current_period_ends_at`, `grace_until` (7 jours) et `referral_code`
  - Table `public.payments` avec moyens génériques (`Mobile Money`, `Carte bancaire`, `Autre moyen de paiement`) et `reference` unique
  - Table `public.payment_webhook_events` et RPC `activate_subscription_from_payment`

---

## 4. Vérification rapide après déploiement

1. Ouvrez `https://stock-pilot-six-sand.vercel.app/api/payments/health` :
   - Tous les indicateurs dans `checks` doivent être `true` (`hasApiKey`, `hasWebhookSecret`, `hasSupabaseServiceRole`, `hasAppUrl`, `gatewayReachable`, `dbTablesReady`) et `webhooksRegistered >= 1`, avec `"ready": true`.
2. Déclenchez un événement `webhook.test` depuis le tableau de bord du fournisseur pour vérifier la réception en `200 OK`.
3. Testez un paiement réel en FCFA depuis l'onglet **Abonnement** :
   - Redirection vers la page de paiement sécurisée, retour sur StockPilot avec vérification automatique, activation atomique en base et génération du reçu WhatsApp sans aucun nom d'opérateur ou prestataire.
