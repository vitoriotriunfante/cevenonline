// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/monitoria/curva_sup_sprint.js
// O QUE É: envio UNICO do sprint de sabado 19/12/2026 (Vitorio, 18/12: "amanha as 08 da manha a curva negativa do time dele com no minimo 5 clientes
//   por vendedor... so supervisores de varejo, respeitando as cotas e pegando os piores"). Ferias coletivas: nenhum outro proativo esta ligado.
// QUEM: supervisores de VAREJO (a separacao Varejo/AS da Champions), do pior % da meta do mes (faturado + carteira, gerot_supervisor_mes) para o melhor;
//   quem ja bateu a meta nao recebe; no maximo 30.
// COMO: 2 envios por chamada (o relogio de 5 min do cron-ceven-partner chama). EXCECAO pedida pelo Vitorio (18/12: 'eu pedi uma excecao'):
//   sem a cota diaria; a excecao vale so para esta mensagem (cfg.excecaoTrava); wa_trava_total continua 'on'.
// LIGA: config_flags 'curva_sup_sprint' = 'AAAA-MM-DD' (o dia do envio). Horario: a partir das 08h00 locais (TCA/MCD/TCG 1 h a menos), ate 13h.
// REGISTRO: curva_sup_envios (dia, filial, nome, pct, status, motivo, em) + bot_msgs tipo 'proativo_curva_sup'.
// =========================================================================
import { respostaPronta } from '../jota/entende.js';
import { criaBase } from '../jota/fontes.js';
import R from '../../../public/regras.js';
import { variantes } from '../jota/base.js';
import { minutoLocal } from './regra_proativo.js';

const MAX = 30;
const DATASET = 'https://raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public/dados_brasileirao.json';
const up = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

export async function filaCurvaSup(env) {
  const D = await (await fetch(DATASET, { signal: AbortSignal.timeout(20000) })).json();
  const varejo = new Map((D.supervisores || []).filter((s) => s.canal === 'VAREJO').map((s) => [s.filial + '|' + up(s.supervisor), s]));
  // META = FATURADO + CARTEIRA (Vitorio, 18/12: "ja falei 500x para pegar o fat + cart"), por supervisor, do GEROT (recarrega ao longo do dia)
  const mes = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
  const { results: A } = await env.DB.prepare('SELECT filial, supervisor, fat_liq, carteira, meta FROM gerot_supervisor_mes WHERE mes = ?').bind(mes).all();
  const soma = new Map();
  for (const a of A || []) { const k = a.filial + '|' + up(a.supervisor); if (!varejo.has(k)) continue; const s = soma.get(k) || { f: 0, m: 0 }; s.f += (Number(a.fat_liq) || 0) + (Number(a.carteira) || 0); s.m += Number(a.meta) || 0; soma.set(k, s); }
  const { results: C } = await env.DB.prepare("SELECT celular, nome, papel, filial, grupo, rca, supervisor FROM bot_contatos WHERE papel = 'supervisor' AND ativo = 1 AND COALESCE(situacao,'ativo') = 'ativo'").all();
  const fila = [];
  for (const c of C || []) {
    const k = c.filial + '|' + up(c.nome); if (!varejo.has(k)) continue;
    const s = soma.get(k); fila.push({ c, k, pct: s && s.m > 0 ? Math.round((1000 * s.f) / s.m) / 10 : null });
  }
  // so quem ainda nao bateu a meta, no maximo os MAX piores (Vitorio, 18/12: 'envie para os 30 piores... tem supervisor que ja bateu a meta')
  return fila.filter((x) => x.pct != null && x.pct < 100).sort((a, b) => a.pct - b.pct).slice(0, MAX);
}

export async function textoCurvaSup(env, origin, c) {
  const B = criaBase(origin, env); B.exMin = 5;
  const r = String(await respostaPronta(B, c, 'curva negativa da equipe', []));
  const nome = String(c.nome || '').split(' ')[0]; const n1 = nome.charAt(0) + nome.slice(1).toLowerCase();
  return `☀️ Bom dia, ${n1}! *Sprint final hoje até as 15h* 🏁\nSegue a curva negativa da sua equipe — no mínimo 5 clientes por vendedor para atacar agora (🔁 = comprou no mês passado, comece por eles):\n\n` + r.replace(/\n*🎯 \*Sugestão do Jota:\*[^\n]*/, '').replace(/\n*\*0\* Voltar ao menu.*$/s, '');
}

// 1 envio por chamada. Devolve o que fez.
export async function passoCurvaSup(env, origin, o = {}) {
  const out = []; for (let i = 0; i < 2; i++) { const r = await umCurvaSup(env, origin, o); out.push(r); if (r.pulado || r.status !== 'ENVIADO') break; await new Promise((ok) => setTimeout(ok, 4000)); }
  return out;
}
async function umCurvaSup(env, origin, { forcarAgora = false } = {}) {
  const db = env.DB, dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const flag = ((await db.prepare("SELECT valor FROM config_flags WHERE chave = 'curva_sup_sprint'").first()) || {}).valor;
  if (flag !== dia) return { pulado: 'nao agendado para hoje' };
  await db.prepare('CREATE TABLE IF NOT EXISTS curva_sup_envios (dia TEXT, filial TEXT, nome TEXT, pct REAL, status TEXT, motivo TEXT, em TEXT, PRIMARY KEY (dia, filial, nome))').run();
  const fila = await filaCurvaSup(env);
  const { results: J } = await db.prepare('SELECT filial, nome FROM curva_sup_envios WHERE dia = ?').bind(dia).all();
  const ja = new Set((J || []).map((x) => x.filial + '|' + x.nome));
  const prox = fila.find((x) => !ja.has(x.c.filial + '|' + x.c.nome) && (forcarAgora || (minutoLocal(x.c.filial) >= 8 * 60 && minutoLocal(x.c.filial) < 13 * 60)));
  // 18/12/2026 (Vitorio: 'apenas 1 msg por supervisor e pronto... depois JOTA proativo desligado ate segunda ordem'): todos tentados ou passou das 13h = desliga o agendamento
  if (ja.size >= MAX) { await db.prepare("UPDATE config_flags SET valor = 'feito' WHERE chave = 'curva_sup_sprint'").run(); return { pulado: 'encerrado: limite de ' + MAX }; }
  if (!fila.length) return { pulado: 'fila vazia: nada marcado como feito' };
  const todos = fila.every((x) => ja.has(x.c.filial + '|' + x.c.nome));
  if (todos || new Date(Date.now() - 3 * 3600e3).getUTCHours() >= 14) { await db.prepare("UPDATE config_flags SET valor = 'feito' WHERE chave = 'curva_sup_sprint'").run(); return { pulado: 'encerrado: proativo desligado' }; }
  if (!prox) return { pulado: 'ninguem na janela agora' };
  // RESERVA ANTES DE ENVIAR: no maximo 1 tentativa por supervisor, mesmo com dois ciclos ao mesmo tempo
  const chave = [dia, prox.c.filial, prox.c.nome];
  const res = await db.prepare("INSERT OR IGNORE INTO curva_sup_envios (dia, filial, nome, pct, status, em) VALUES (?, ?, ?, ?, 'ENVIANDO', datetime('now'))").bind(...chave, prox.pct).run();
  if (!(res.meta && res.meta.changes === 1)) return { pulado: 'outro ciclo ja pegou este supervisor' };
  let status = 'ERRO', motivo = null, texto = '';
  try {
    texto = await textoCurvaSup(env, origin, prox.c);
    if (!/ • .*#\d+/.test(texto)) { status = 'SEM_LISTA'; motivo = 'a carteira nao trouxe clientes; nada foi enviado'; }
    else {
      const cfg = { ...R.evoCfg(env), excecaoTrava: 'curva_sup_sprint' };   // excecao so desta mensagem; wa_trava_total continua 'on'
      let e = null;
      for (const n of variantes(prox.c.celular)) { e = await R.enviarTexto(cfg, n, texto); if (e.ok || !(e.status >= 400 && e.status < 500)) break; }   // outra grafia do numero so quando o WhatsApp recusou; sem resposta = nao repete
      if (e && e.ok) status = 'ENVIADO'; else motivo = String((e && (e.erro || e.status)) || 'falhou').slice(0, 200);
    }
  } catch (x) { motivo = String((x && x.message) || x).slice(0, 200); }
  await db.prepare('UPDATE curva_sup_envios SET status = ?, motivo = ? WHERE dia = ? AND filial = ? AND nome = ?').bind(status, motivo, ...chave).run();
  if (status === 'ENVIADO') await db.prepare('INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?,?,?,?,?)').bind(prox.c.celular, prox.c.nome, 'out', texto.slice(0, 4000), 'proativo_curva_sup').run();
  return { filial: prox.c.filial, nome: prox.c.nome, pct: prox.pct, status, motivo };
}
