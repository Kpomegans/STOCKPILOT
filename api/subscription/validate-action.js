import { canUse, checkLimit, validatePlanDowngrade } from '../_payments/gate.js';
import { getSupabaseAdmin, getUserCompanyId, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';
import { buildSubscriptionSnapshot } from './status.js';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body;
}

/**
 * Contrôle côté serveur des fonctionnalités (canUse), limites (checkLimit) et baisses de plan.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const { user, error: authErr } = await verifyUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ success: false, error: authErr || 'Session invalide.' });
    }

    const body = parseBody(req);
    const { feature, resource, currentCount = 0, targetPlanId, currentUsage = {} } = body;

    const admin = getSupabaseAdmin();
    const companyId = await getUserCompanyId(admin, user.id);

    let subRow = null;
    let dbCounts = {
      products: Number(currentUsage?.products || currentCount || 0),
      shops: Math.max(1, Number(currentUsage?.shops || 1)),
      users: Math.max(1, Number(currentUsage?.users || 1))
    };

    if (admin) {
      const { data: subByUser } = await admin
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      subRow = subByUser;
      if (!subRow && companyId) {
        const { data: subByCompany } = await admin
          .from('subscriptions')
          .select('*')
          .eq('company_id', companyId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        subRow = subByCompany;
      }

      if (companyId) {
        const [{ count: pCount }, { count: sCount }, { count: uCount }] = await Promise.all([
          admin.from('products').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
          admin.from('stores').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
          admin.from('company_memberships').select('id', { count: 'exact', head: true }).eq('company_id', companyId)
        ]);
        dbCounts = {
          products: Math.max(dbCounts.products, pCount || 0),
          shops: Math.max(dbCounts.shops, sCount || 1),
          users: Math.max(dbCounts.users, uCount || 1)
        };
      }
    }

    const subscription = buildSubscriptionSnapshot(subRow, user.created_at);

    if (targetPlanId) {
      const downgradeCheck = validatePlanDowngrade(targetPlanId, dbCounts);
      return res.status(downgradeCheck.allowed ? 200 : 422).json({
        success: downgradeCheck.allowed,
        ...downgradeCheck
      });
    }

    if (resource) {
      const countToVerify = Math.max(Number(currentCount || 0), Number(dbCounts[resource] || 0));
      const limitCheck = checkLimit(subscription, resource, countToVerify);
      return res.status(limitCheck.allowed ? 200 : 403).json({
        success: limitCheck.allowed,
        ...limitCheck
      });
    }

    if (feature) {
      const featCheck = canUse(subscription, feature);
      return res.status(featCheck.allowed ? 200 : 403).json({
        success: featCheck.allowed,
        ...featCheck
      });
    }

    return res.status(400).json({
      success: false,
      error: 'Précisez feature, resource ou targetPlanId.'
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: 'Erreur lors du contrôle serveur de l’abonnement.'
    });
  }
}
