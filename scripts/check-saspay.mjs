import fs from 'node:fs';
import path from 'node:path';

const envLocalPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

const apiKey = (process.env.SASPAY_API_KEY || '').trim();
const webhookSecret = (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
const appUrl = (process.env.APP_URL || '').trim();

console.log('--- Vérification configuration SasPay ---');
console.log('SASPAY_API_KEY       :', apiKey ? `présente (${apiKey.startsWith('sk_live_') ? 'production sk_live' : apiKey.startsWith('sk_test_') ? 'sandbox sk_test' : 'format inconnu'})` : 'MANQUANTE');
console.log('SASPAY_WEBHOOK_SECRET:', webhookSecret ? 'présent' : 'MANQUANT');
console.log('APP_URL              :', appUrl || 'non définie');

try {
  const countriesRes = await fetch(`${SASPAY_BASE_URL}/countries/`, {
    headers: { Accept: 'application/json' }
  });
  console.log('GET /countries/      :', countriesRes.status, countriesRes.ok ? 'OK' : 'ERREUR');
} catch (err) {
  console.log('GET /countries/      : ERREUR RÉSEAU -', err.message);
}

if (!apiKey) {
  console.log('GET /pricing/my-rates/: ignoré (SASPAY_API_KEY manquante)');
  process.exitCode = 1;
} else {
  try {
    const ratesRes = await fetch(`${SASPAY_BASE_URL}/pricing/my-rates/`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`
      }
    });
    console.log('GET /pricing/my-rates/:', ratesRes.status, ratesRes.ok ? 'OK' : 'ERREUR');
    if (!ratesRes.ok) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.log('GET /pricing/my-rates/: ERREUR RÉSEAU -', err.message);
    process.exitCode = 1;
  }
}
