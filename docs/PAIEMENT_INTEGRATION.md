# Guide d'intégration du paiement — StockPilot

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
- **Point de branchement serveur** : `api/_payments/index.js`
  - Interface `PaymentProvider` : `createPayment`, `verifyPayment`, `handleWebhook`.
  - Fonction unique d'activation idempotente : `activateSubscription(admin, { payment, verification })` → appelle la fonction SQL atomique `public.activate_subscription_from_payment`.

---

## 2. Fournisseurs disponibles & personnalisation

1. **Fournisseur de simulation (`api/_payments/providers/simulation.js`)** :
   - Actif uniquement quand `PAYMENT_PROVIDER=simulation` en développement local.
   - Strictement bloqué en production (`isProductionEnvironment()`).
   - Permet de tester `reussi`, `echoue`, `en_attente` et `annule` directement depuis l'interface.
2. **Fournisseur réel (`api/_payments/providers/gateway.js`)** :
   - Actif quand `PAYMENT_PROVIDER=reel`.
   - Lit uniquement les variables d'environnement serveur : `PAYMENT_API_URL`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `APP_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
3. **Modèle vide commenté (`api/_payments/providers/custom.template.js`)** :
   - Prêt à recevoir n'importe quelle autre API REST : implémentez `createPayment`, `verifyPayment`, `handleWebhook` puis importez `customProvider` dans `api/_payments/index.js`.

---

## 3. Variables d'environnement serveur (à ne jamais commiter)

```env
PAYMENT_PROVIDER=reel
PAYMENT_API_URL=
PAYMENT_API_KEY=
PAYMENT_WEBHOOK_SECRET=
APP_URL=https://stock-pilot-six-sand.vercel.app
SUPABASE_SERVICE_ROLE_KEY=
```

- **URL de notification (webhook)** : `https://stock-pilot-six-sand.vercel.app/api/payments/webhook`
- **URL de retour client** : `https://stock-pilot-six-sand.vercel.app/?payment_ref=<reference>`

---

## 4. Base de données (Supabase)

Exécutez le script SQL dans **Supabase Dashboard → SQL Editor** :
- `supabase/migrations/20261220_subscriptions_and_payments.sql`
  - Table `public.plans`
  - Table `public.subscriptions` rattachée au compte propriétaire (`user_id`), incluant `starts_at`, `current_period_ends_at`, `grace_until` (7 jours) et `referral_code` (prévu, inactif)
  - Table `public.payments` avec moyens génériques (`Mobile Money`, `Carte bancaire`, `Autre moyen de paiement`) et `reference` unique
  - Table `public.payment_webhook_events` et RPC `activate_subscription_from_payment`

---

## 5. Scénarios de test à vérifier

1. **Essai gratuit 30 jours** : vérifier que le badge header cliquable affiche `Essai gratuit · X jours restants` et ouvre toutes les fonctions Business (multi-boutiques, scanner, export Excel/PDF, délégation).
2. **Gating par plan & limites** :
   - En Starter : vérifier le blocage au 101ᵉ produit, le blocage du scanner, du carnet clients, des rapports 30 j et du changement de profil avec le bouton « Passer au plan supérieur ».
   - En Pro : vérifier le blocage d'une 2ᵉ boutique et de la délégation fine des droits.
3. **Parcours simulation (`PAYMENT_PROVIDER=simulation` en local)** :
   - Paiement réussi → activation + reçu partageable sur WhatsApp (sans aucun nom d'opérateur ou prestataire).
   - Paiement échoué / annulé → message rassurant + bouton « Réessayer ».
   - Paiement en attente → polling auto (3 s / 60 s) puis bouton « Vérifier à nouveau ».
   - Double clic sur « Payer » → réutilise la transaction `en_attente` existante.
4. **Rappels, grâce et lecture seule** :
   - À J-3 et J-1 : bannière de rappel visible avec bouton « Renouveler ».
   - Pendant les 7 jours après échéance : bandeau « Période de grâce ».
   - Après 7 jours de grâce : mode lecture seule (consultation et export Excel/PDF fonctionnels, nouvelles ventes et ajouts bloqués).
5. **Changement de plan & sécurité** :
   - Baisse de plan refusée si le compte dépasse les limites du plan cible (> 100 produits ou > 1 boutique).
   - Double notification webhook ou signature invalide : 2ᵉ notification ignorée (`duplicate: true`), mauvaise signature rejetée en `401`.
