import { withAdminAuth, logAdminAction } from '../lib/adminAuth.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';
import { buildSubscriptionSnapshot } from '../subscription/status.js';
import { TRIAL_DAYS, GRACE_DAYS } from '../../plans.config.js';

/**
 * POST /api/admin/account-action
 * Actions du super admin sur un compte :
 *  - prolonger_essai : ajoute 7 jours à la fin d'essai d'un compte
 *  - envoyer_rappel : prépare un rappel WhatsApp (ne pousse pas d'envoi auto)
 * Réservé au super administrateur.
 */
const handler = async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(503).json({ success: false, error: 'Base de données non configurée côté serveur.' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  let body;
  try {
    body = await readRawBodyJson(req);
  } catch {
    res.setHeader('Content-Type', 'application/json');
    return res.status(400).json({ success: false, error: 'Corps de requête invalide.' });
  }

  const { target_user_id, action, details = {} } = body || {};

  if (!target_user_id || typeof target_user_id !== 'string') {
    res.setHeader('Content-Type', 'application/json');
    return res.status(400).json({ success: false, error: 'Identifiant du compte cible requis.' });
  }

  const adminUserId = req.adminUser?.id;

  try {
    if (action === 'prolonger_essai') {
      return await handleProlongerEssai(admin, adminUserId, target_user_id, details, res);
    }

    if (action === 'envoyer_rappel') {
      return await handleEnvoyerRappel(admin, adminUserId, target_user_id, details, res);
    }

    res.setHeader('Content-Type', 'application/json');
    return res.status(400).json({ success: false, error: 'Action inconnue.' });
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(500).json({ success: false, error: err.message || 'Erreur interne.' });
  }
};

/**
 * Lit le corps JSON de la requête.
 */
async function readRawBodyJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => {
      try {
        const buf = Buffer.concat(chunks);
        resolve(buf.length ? JSON.parse(buf.toString('utf8')) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Prolonge l'essai gratuit d'un compte de 7 jours.
 * Met à jour trial_ends_at dans subscriptions (ou crée une ligne si absente),
 * écrit un événement admin_events et une entrée admin_audit.
 */
async function handleProlongerEssai(admin, adminUserId, targetUserId, details, res) {
  // Vérifier que le compte cible existe
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, email, full_name')
    .eq('id', targetUserId)
    .maybeSingle();

  if (profErr || !profile) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(404).json({ success: false, error: 'Compte cible introuvable.' });
  }

  // Récupérer l'abonnement existant ou créer une ligne d'essai
  const { data: subRow, error: subErr } = await admin
    .from('subscriptions')
    .select('*')
    .eq('user_id', targetUserId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const now = new Date();
  let trialEndsAt;
  if (subRow && subRow.trial_ends_at && new Date(subRow.trial_ends_at) > now) {
    // Prolonger l'essai existant de 7 jours
    trialEndsAt = new Date(new Date(subRow.trial_ends_at).getTime() + 7 * 86400000);
  } else {
    // Créer ou réinitialiser un essai de 30 + 7 jours
    trialEndsAt = new Date(Date.now() + (TRIAL_DAYS + 7) * 86400000);
  }

  const trialEndsAtIso = trialEndsAt.toISOString();

  let updatedSub;
  if (subRow) {
    const { data, error } = await admin
      .from('subscriptions')
      .update({
        trial_ends_at: trialEndsAtIso,
        status: 'actif',
        updated_at: new Date().toISOString()
      })
      .eq('id', subRow.id)
      .select()
      .maybeSingle();
    if (error) throw error;
    updatedSub = data;
  } else {
    const { data, error } = await admin
      .from('subscriptions')
      .insert({
        user_id: targetUserId,
        plan: 'essai',
        status: 'actif',
        trial_ends_at: trialEndsAtIso,
        current_period_ends_at: trialEndsAtIso,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select()
      .maybeSingle();
    if (error) throw error;
    updatedSub = data;
  }

  // Journaliser l'événement plateforme
  await admin.rpc('log_admin_event', {
    p_type: 'account_trial_extended',
    p_event_key: `user_${targetUserId}_trial_extended_${Date.now()}`,
    p_account_id: targetUserId,
    p_account_type: 'user',
    p_detail: {
      action: 'prolonger_essai_7_jours',
      admin_user_id: adminUserId,
      target_email: profile.email,
      new_trial_ends_at: trialEndsAtIso,
      previous: details.previous || null
    },
    p_severity: 'info'
  });

  // Journaliser l'action admin
  await logAdminAction(adminUserId, targetUserId, 'prolonger_essai', {
    target_email: profile.email,
    target_full_name: profile.full_name,
    new_trial_ends_at: trialEndsAtIso,
    days_added: 7,
    ...details
  });

  const snapshot = buildSubscriptionSnapshot(updatedSub, profile.created_at || now.toISOString());

  res.setHeader('Content-Type', 'application/json');
  return res.status(200).json({
    success: true,
    message: 'Essai prolongé de 7 jours ✓',
    account: {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name
    },
    subscription: snapshot
  });
}

/**
 * Prépare un rappel WhatsApp pour un compte (ne pousse aucun envoi automatique).
 * Retourne le message à envoyer manuellement par l'admin.
 */
async function handleEnvoyerRappel(admin, adminUserId, targetUserId, details, res) {
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, email, full_name, phone')
    .eq('id', targetUserId)
    .maybeSingle();

  if (profErr || !profile) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(404).json({ success: false, error: 'Compte cible introuvable.' });
  }

  // Récupérer l'abonnement pour personnaliser le rappel
  const { data: subRow } = await admin
    .from('subscriptions')
    .select('plan, status, trial_ends_at, current_period_ends_at, grace_until')
    .eq('user_id', targetUserId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const now = new Date();
  const trialEndsAt = subRow?.trial_ends_at ? new Date(subRow.trial_ends_at) : null;
  const daysRemaining = trialEndsAt ? Math.max(0, Math.ceil((trialEndsAt - now) / 86400000)) : 0;

  const message = `Bonjour ${profile.full_name || 'client StockPilot'}, c'est un rappel pour votre abonnement StockPilot (plan ${subRow?.plan || 'essai'}). ${daysRemaining > 0 ? `Il vous reste ${daysRemaining} jour(s) avant la fin de votre essai.` : 'Votre essai est arrivé à échéance, renouvelez votre abonnement pour continuer d utiliser StockPilot.'}`;

  // Journaliser l'action admin (rappel préparé, pas d'envoi auto)
  await logAdminAction(adminUserId, targetUserId, 'envoyer_rappel_whatsapp', {
    target_email: profile.email,
    target_full_name: profile.full_name,
    target_phone: profile.phone || null,
    message_prepare: message,
    canal: 'whatsapp',
    envoi_auto: false,
    ...details
  });

  // Événement plateforme
  await admin.rpc('log_admin_event', {
    p_type: 'account_reminder_sent',
    p_event_key: `user_${targetUserId}_reminder_${Date.now()}`,
    p_account_id: targetUserId,
    p_account_type: 'user',
    p_detail: {
      action: 'envoyer_rappel_whatsapp',
      admin_user_id: adminUserId,
      target_email: profile.email,
      days_remaining: daysRemaining,
      canal: 'whatsapp'
    },
    p_severity: 'info'
  });

  res.setHeader('Content-Type', 'application/json');
  return res.status(200).json({
    success: true,
    message: 'Rappel préparé (envoi manuel par l admin, pas d envoi automatique).',
    account: {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      phone: profile.phone || null
    },
    rappel: {
      canal: 'whatsapp',
      message,
      jours_restants: daysRemaining
    }
  });
}

export default withAdminAuth(handler);

export const config = {
  api: {
    bodyParser: false
  }
};
