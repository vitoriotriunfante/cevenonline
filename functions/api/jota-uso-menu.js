// =========================================================================
// FICHA: functions/api/jota-uso-menu.js   (Vitorio, 18/12/2026: "kd as analises? graficos? ... especialmente dos supervisores quero saber pergunta por
//   pergunta do menu? quem pede matinal? vespertina? curva negativa... e tudo dos menus!!!")
// Le so o D1: bot_msgs (mensagens recebidas) + bot_contatos (papel, filial, supervisor). O JOTA nao grava qual item respondeu, entao cada pergunta e
// classificada aqui com as MESMAS regras do JOTA (liga_mix.js: MENU_*, temaDoTexto / temaDoTextoSup) e o numero digitado vira o item do menu do papel.
// Tambem: nota/ajudou das respostas (bot_msgs out). GET ?dias=30. Acesso: chave admin ou senha da Central.
// =========================================================================
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import { MENU_VENDEDOR, MENU_SUPERVISOR, temaDoTexto, temaDoTextoSup } from '../_lib/jota/respostas/liga_mix.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const fim8 = (c) => String(c || '').replace(/\D/g, '').slice(-8);
const curto = (s) => String(s).split(':')[0].trim();

// temas fora dos menus numerados (gestao, momentos e conversa)
const EXTRAS = [
  ['Matinal', /MATINAL/], ['Vespertina', /VESPERTIN/], ['Bom dia / plano do dia', /^\W*(BOM DIA|BOA TARDE|BOA NOITE|OI|OLA)\b/], ['Pediu o menu', /^\W*MENU\W*$|\bMENU\b/],
  ['Curva negativa', /CURVA/], ['Agradecimento', /OBRIGAD|VALEU|TOP\b|SHOW\b|BLZ|BELEZA|\bOK\b/], ['Áudio / mídia', /^\W*$/],
];

function classifica(papel, texto) {
  const t = norm(texto).trim();
  const num = /^(\d{1,2})(?:[.,](\d))?$/.exec(t);
  if (num) {
    const M = papel === 'supervisor' ? MENU_SUPERVISOR : papel === 'vendedor' ? MENU_VENDEDOR : null;
    const it = M && M[Number(num[1]) - 1];
    return it ? `${num[1]}. ${curto(it[0])}` : `Número ${num[1]} (menu de ${papel || '?'})`;
  }
  for (const [rot, re] of EXTRAS.slice(0, 2)) if (re.test(t)) return rot;
  const k = papel === 'supervisor' ? temaDoTextoSup(t) : papel === 'vendedor' ? temaDoTexto(t) : null;
  if (k) { const M = papel === 'supervisor' ? MENU_SUPERVISOR : MENU_VENDEDOR; const it = M[k - 1]; if (it) return `${k}. ${curto(it[0])}`; }
  for (const [rot, re] of EXTRAS.slice(2)) if (re.test(t)) return rot;
  return 'Outros (texto livre)';
}

export async function onRequestGet({ request, env }) {
  if (!(await chaveAdminOk(env, request))) { const { exigeSenhaEquipe } = await import('../_lib/senha_equipe.js'); const n = await exigeSenhaEquipe(request, env, H); if (n) return n; }
  const db = env.DB, u = new URL(request.url), dias = Math.min(90, Math.max(1, Number(u.searchParams.get('dias')) || 30));
  const [IN, CT, AV] = await Promise.all([
    db.prepare("SELECT celular, quando, substr(texto, 1, 200) texto FROM bot_msgs WHERE direcao = 'in' AND (tipo IS NULL OR tipo = 'pendente') AND quando >= datetime('now', ?)").bind(`-${dias} days`).all().then((r) => r.results || []).catch(() => []),
    db.prepare("SELECT celular, nome, papel, filial, grupo, supervisor, rca FROM bot_contatos WHERE papel <> 'grupo'").all().then((r) => r.results || []).catch(() => []),
    db.prepare("SELECT celular, ajudou, nota FROM bot_msgs WHERE direcao = 'out' AND (ajudou IS NOT NULL OR nota IS NOT NULL) AND quando >= datetime('now', ?)").bind(`-${dias} days`).all().then((r) => r.results || []).catch(() => []),
  ]);
  const C = new Map(); for (const c of CT) if (!C.has(fim8(c.celular))) C.set(fim8(c.celular), c);
  const pessoas = new Map(), itens = new Map(), porDia = new Map(), outros = [];
  for (const m of IN) {
    const c = C.get(fim8(m.celular)); if (!c) continue;
    const papel = c.papel || '?', item = classifica(papel, m.texto), dia = String(m.quando).slice(0, 10);
    const pk = fim8(m.celular);
    if (!pessoas.has(pk)) pessoas.set(pk, { nome: c.nome, papel, filial: String(c.filial || '').toUpperCase().slice(0, 3), grupo: c.grupo || '', supervisor: c.supervisor || '', rca: c.rca || '', n: 0, dias: new Set(), itens: {}, ultima: null, ajudou: 0, nao_ajudou: 0, notas: [] });
    const P = pessoas.get(pk); P.n++; P.dias.add(dia); P.itens[item] = (P.itens[item] || 0) + 1; if (!P.ultima || m.quando > P.ultima) P.ultima = m.quando;
    const ik = papel + '|' + item; if (!itens.has(ik)) itens.set(ik, { papel, item, n: 0, pessoas: new Set() }); const I = itens.get(ik); I.n++; I.pessoas.add(pk);
    const dk = dia + '|' + papel; porDia.set(dk, (porDia.get(dk) || 0) + 1);
    if (item === 'Outros (texto livre)' && outros.length < 400) outros.push({ papel, nome: c.nome, filial: P.filial, quando: m.quando, texto: m.texto });
  }
  for (const a of AV) { const P = pessoas.get(fim8(a.celular)); if (!P) continue; if (a.ajudou === 1) P.ajudou++; else if (a.ajudou === 0) P.nao_ajudou++; if (a.nota != null) P.notas.push(Number(a.nota)); }
  return j({ ok: true, dias, total: IN.length,
    menus: { vendedor: MENU_VENDEDOR.map((x, i) => `${i + 1}. ${curto(x[0])}`), supervisor: MENU_SUPERVISOR.map((x, i) => `${i + 1}. ${curto(x[0])}`) },
    itens: [...itens.values()].map((x) => ({ papel: x.papel, item: x.item, n: x.n, pessoas: x.pessoas.size })).sort((a, b) => b.n - a.n),
    por_dia: [...porDia.entries()].map(([k, n]) => { const [dia, papel] = k.split('|'); return { dia, papel, n }; }).sort((a, b) => a.dia.localeCompare(b.dia)),
    pessoas: [...pessoas.values()].map((p) => ({ ...p, dias: p.dias.size, nota_media: p.notas.length ? Math.round(10 * p.notas.reduce((s, x) => s + x, 0) / p.notas.length) / 10 : null, notas: undefined })).sort((a, b) => b.n - a.n),
    outros });
}
