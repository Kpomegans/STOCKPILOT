import { withAdminAuth } from '../lib/adminAuth.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';

/**
 * GET /api/admin/events
 * Liste les événements de la console administrateur (admin_events).
 * Réservé au super administrateur.
 */
const handler = async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(503).json({ success: false, error: 'Base de données non configurée côté serveur.' });
  }

  try {
    const { data, error } = await admin
      .from('admin_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      res.setHeader('Content-Type', 'application/json');
      return res.status(500).json({ success: false, error: error.message });
    }

    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({ success: true, events: data || [] });
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(500).json({ success: false, error: err.message || 'Erreur interne.' });
  }
};

export default withAdminAuth(handler);

export const config = {
  api: {
    bodyParser: false
  }
};
