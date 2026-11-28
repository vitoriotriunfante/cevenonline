// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/ceven_partner.js
// O QUE É: Cliente HTTP puro da API oficial de Parceiro Externo do CEVEN
//   (OAuth2 Client Credentials via X-Api-Key -> JWT Bearer 1h).
//   Zero URL hardcoded: lê sempre de env.CEVEN_PARTNER_BASE_URL e
//   env.CEVEN_PARTNER_API_KEY (Cloudflare Pages secrets).
// =========================================================================

let tokenCache = { token: null, exp: 0 };

function getBaseUrl(env) {
  const base = String((env && env.CEVEN_PARTNER_BASE_URL) || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('CEVEN_PARTNER_BASE_URL nao configurado');
  return base;
}

function getApiKey(env) {
  const key = String((env && env.CEVEN_PARTNER_API_KEY) || '').trim();
  if (!key) throw new Error('CEVEN_PARTNER_API_KEY nao configurado');
  return key;
}

export async function obterTokenPartner(env, forcar = false) {
  const agora = Date.now();
  if (!forcar && tokenCache.token && agora < tokenCache.exp) {
    return tokenCache.token;
  }
  const base = getBaseUrl(env);
  const key = getApiKey(env);
  const r = await fetch(`${base}/api/partner/token`, {
    method: 'POST',
    headers: {
      'X-Api-Key': key,
      Accept: 'application/json',
      'User-Agent': 'VarejoTriunfante-Sync/1.0',
    },
    signal: AbortSignal.timeout(15000),
  });
  const txt = await r.text();
  if (!r.ok) {
    throw new Error(`Partner /token HTTP ${r.status}: ${txt.slice(0, 180)}`);
  }
  let j = {};
  try { j = JSON.parse(txt); } catch { throw new Error('Partner /token resposta nao-JSON'); }
  if (!j.access_token) throw new Error('Partner /token sem access_token');
  const ttlMs = Math.max(60, Math.min(3500, (Number(j.expires_in) || 3600) - 300)) * 1000;
  tokenCache = { token: j.access_token, exp: agora + ttlMs };
  return tokenCache.token;
}

export async function buscarBlocoPartner(env, bloco, { filial = 'TODAS', data = null, desde = null, timeoutMs = 45000 } = {}) {
  const t0 = Date.now();
  const base = getBaseUrl(env);
  const qs = new URLSearchParams({ bloco: String(bloco), filial: String(filial || 'TODAS') });
  if (data) qs.set('data', String(data));
  if (desde) qs.set('desde', String(desde));
  const url = `${base}/api/partner/dados?${qs.toString()}`;

  let token = await obterTokenPartner(env, false);
  let r = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'VarejoTriunfante-Sync/1.0',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (r.status === 401) {
    token = await obterTokenPartner(env, true);
    r = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'VarejoTriunfante-Sync/1.0',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  const txt = await r.text();
  if (!r.ok) {
    throw new Error(`Partner /dados?bloco=${bloco}&filial=${filial} HTTP ${r.status}: ${txt.slice(0, 180)}`);
  }
  let j = {};
  try { j = JSON.parse(txt); } catch { throw new Error(`Partner /dados?bloco=${bloco} resposta nao-JSON`); }
  return {
    ok: true,
    status: r.status,
    gerado_em: j.gerado_em || new Date().toISOString(),
    bloco: j.bloco || bloco,
    filial: j.filial || filial,
    dados: j.dados,
    falhas: Array.isArray(j.falhas) ? j.falhas : [],
    duracao_ms: Date.now() - t0,
  };
}
