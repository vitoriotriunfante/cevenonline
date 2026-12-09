// =========================================================================
// FICHA DO ARQUIVO
// O QUE É: painel gerencial dos SUPERVISORES na semana (Vitório, 06/10/2026): para cada supervisor, de segunda a sexta,
//          fez / não fez o compromisso matinal (até 10h) e a rota (RET). Alimenta a tela da Matriz e a da filial.
// PROJETO: CFTV/TV. LÊ: CEVEN /api/admin/login + matriz-compromissos e matriz-ret (um período de segunda a sexta, todas as filiais).
// PARÂMETROS: ?filial=SIG (opcional; vazio = todas) · ?semana=AAAA-MM-DD (qualquer dia da semana; padrão = hoje) · ?debug=1 (amostra crua)
// REGRA: nunca inventa dado. Dia futuro = null (a tela mostra "—"); feriado nacional = 'feriado'; sem resposta do CEVEN = erro.
// =========================================================================
import { NAO_SUPERVISORES, normNome } from '../_lib/nao_supervisores.js';
import { supervisoresAtivos, ehAtivo } from '../_lib/sup_ativos.js';
import { tokenAdmin, ultimaFalhaLogin } from '../_lib/ceven_admin_token.js';
import { comCache } from '../_lib/cache_borda.js';
import R from '../../public/regras.js'; // regras unicas (public/regras.js)
import { CEVEN_APP_SECRET } from '../_lib/ceven_auth.js';
const CEVEN = 'https://ceven.drivetriunfante-locomotiva.com.br';
const FERIADOS = ['2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01', '2026-06-04', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25'];
let cacheDados = { chave: '', exp: 0, corpo: null };

// token de admin COMPARTILHADO entre as copias do site (15/10/2026: logins simultaneos eram recusados -> "login no CEVEN falhou")
const token = (env) => tokenAdmin(env);
async function getJson(url, tk) {
  try {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tk, 'User-Agent': 'Mozilla/5.0', 'X-App-Secret': CEVEN_APP_SECRET }, signal: AbortSignal.timeout(25000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
const limpa = (n) => String(n || '').replace(/^CLT\s*-\s*/i, '').replace(/^CLT\s+/i, '').trim();
const iso = (d) => d.toISOString().slice(0, 10);

function hojeBrt() { return R.hojeSP(); }
// segunda a sexta da semana que contem 'ref' (AAAA-MM-DD)
function diasDaSemana(ref) {
  const d = new Date(ref + 'T12:00:00Z');
  const dow = d.getUTCDay() || 7; // 1=segunda ... 7=domingo
  const seg = new Date(d.getTime() - (dow - 1) * 86400000);
  return Array.from({ length: 5 }, (_, i) => iso(new Date(seg.getTime() + i * 86400000)));
}
const feitoNoDia = (s, i) => !!(s && ((s.porDia && s.porDia[i]) || (s.dias && s.dias[i])));

async function semCache({ request, env }) {
  const cors = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  const url = new URL(request.url);
  const filial = (url.searchParams.get('filial') || '').toLowerCase().replace(/1$/, '');
  const hoje = hojeBrt();
  const ref = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('semana') || '') ? url.searchParams.get('semana') : hoje;
  const debug = url.searchParams.has('debug');
  if (filial && !/^[a-z]{3}$/.test(filial)) return new Response(JSON.stringify({ erro: 'filial (sigla) invalida' }), { status: 400, headers: cors });
  if (!env.CEVEN_ADMIN_USER || !env.CEVEN_ADMIN_PASS) return new Response(JSON.stringify({ erro: 'segredos não configurados' }), { status: 503, headers: cors });

  const dias = diasDaSemana(ref);
  const chave = dias[0] + '|' + (debug ? 'd' : '');
  let comp, ret;
  if (!debug && cacheDados.chave === chave && Date.now() < cacheDados.exp) ({ comp, ret } = cacheDados.corpo);
  else {
    const tk = await token(env);
    if (!tk) return new Response(JSON.stringify({ erro: 'login no CEVEN falhou', motivo: ultimaFalhaLogin }), { status: 502, headers: cors });
    [comp, ret] = await Promise.all([
      getJson(`${CEVEN}/api/admin/supervisores/matriz-compromissos?dataInicio=${dias[0]}&dataFim=${dias[4]}`, tk),
      getJson(`${CEVEN}/api/admin/supervisores/matriz-ret?dataInicio=${dias[0]}&dataFim=${dias[4]}`, tk)
    ]);
    if (!comp || !ret) return new Response(JSON.stringify({ erro: 'CEVEN não respondeu (compromissos/RET)' }), { status: 502, headers: cors });
    cacheDados = { chave, exp: Date.now() + 3 * 60 * 1000, corpo: { comp, ret } };
  }
  if (debug) {
    const a = (comp.supervisores || [])[0], b = (ret.supervisores || [])[0];
    return new Response(JSON.stringify({ dias, chaves_comp: Object.keys(comp), exemplo_comp: a, chaves_ret: Object.keys(ret), exemplo_ret: b }), { headers: cors });
  }

  const estadoDia = (data) => (FERIADOS.includes(data) ? 'feriado' : data > hoje ? 'futuro' : 'passado');
  const ativos = await supervisoresAtivos(env);
  // 09/12/2026: o RET do CEVEN admin (matriz-ret) vinha vazio para quase todos; a Partner (Locomotiva) manda o RET com check-in de cada visita
  // (D1 ceven_api_supervisores_ret, desde 26/11). Rota feita no dia = qualquer um dos dois.
  const retP = new Set();
  try { const q = await env.DB.prepare('SELECT DISTINCT dia, filial, supervisor_nome n FROM ceven_api_supervisores_ret WHERE dia >= ? AND dia <= ?').bind(dias[0], dias[4]).all(); for (const x of q.results || []) retP.add(x.dia + '|' + x.filial + '|' + limpa(x.n).toUpperCase()); } catch (e) { /* sem a tabela: so o CEVEN */ }
  const porFilial = {};
  for (const s of comp.supervisores || []) {
    const sig = String(s.filial || '').replace(/1$/, '').toUpperCase();
    if (!sig || (filial && sig.toLowerCase() !== filial)) continue;
    const nome = limpa(s.nome);
    if (/^(GERENTE\b|RCAS INATIVOS|VENDA EMPRESA|SEM SUPERVISOR)/i.test(nome)) continue; // "GERENTE xxx" = vendedor ligado direto ao gerente, nao e supervisor
    if (NAO_SUPERVISORES.some((x) => x.nome === normNome(s.nome) && x.filial === sig)) continue; // decisao 04/10/2026: nao e supervisor
    if (!ehAtivo(ativos, sig, s.nome)) continue; // conta que o CEVEN lista na matriz mas nao tem vendedor na arvore viva = nao e supervisor ativo (07/10/2026)
    const r = (ret.supervisores || []).find((x) => x.id === s.id || x.nome === s.nome);
    const lista = (porFilial[sig] = porFilial[sig] || []);
    lista.push({
      id: s.id, nome,
      dias: dias.map((data, i) => {
        const e = estadoDia(data);
        if (e === 'feriado' || e === 'futuro') return { data, estado: e, comp: null, ret: null };
        return { data, estado: 'passado', comp: feitoNoDia(s, i), ret: feitoNoDia(r, i) || retP.has(data + '|' + sig + '|' + String(nome).toUpperCase().trim()) };
      })
    });
  }
  for (const l of Object.values(porFilial)) l.sort((a, b) => a.nome.localeCompare(b.nome));
  return new Response(JSON.stringify({ hoje, dias, filiais: porFilial, consultado_em: new Date().toISOString() }), { headers: cors });
}

// CACHE (25/10/2026, custo Cloudflare): varias TVs/telas = 1 consulta ao CEVEN a cada 10 min. ?fresco=1 ignora o cache.
export const onRequestGet = (ctx) => comCache(ctx, 600, semCache);
