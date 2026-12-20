import { createClient } from '@supabase/supabase-js';

function getSupabaseUrl() {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

function getSupabaseAnonKey() {
  return (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
}

export function getSupabaseAdmin() {
  const url = getSupabaseUrl();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

/**
 * Vérifie le JWT Bearer Supabase envoyé par le navigateur.
 */
export async function verifyUserFromRequest(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';

  if (!token) {
    return { user: null, error: 'Authentification requise.' };
  }

  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) {
    return { user: null, error: 'Configuration d’authentification serveur incomplète.' };
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) {
    return { user: null, error: 'Session expirée ou invalide. Veuillez vous reconnecter.' };
  }

  return { user: data.user, error: null };
}

export async function getUserCompanyId(admin, userId) {
  if (!admin || !userId) return null;
  const { data } = await admin
    .from('company_memberships')
    .select('company_id')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.company_id || null;
}
