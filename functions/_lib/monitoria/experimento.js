// =========================================================================
// FICHA: functions/_lib/monitoria/experimento.js   (camada 2 do MONITOR.IA, Vitorio 01/12/2026: grupo de controle "otimo, faz sentido")
// O QUE E: sorteio dos supervisores em TRATAMENTO (recebe alerta) x CONTROLE (alerta e registrado, NAO sai), estratificado por filial,
//   para medir o efeito real do alerta na conversao (o funil compara os dois bracos). Mais:
//   - TETO de 3 alertas do MONITOR.IA por supervisor por dia (todas as regras somadas);
//   - tipos que viraram so registro (sem envio): justifica_tudo e just_zero (468 e 142 eventos, ~0 resolvidos; vao para relatorio do gerente).
// O sorteio e fixo no periodo (tabela monitoria_experimento); refazer = ?so=sorteio&refaz=1.
// =========================================================================
// 01/12/2026 (Vitorio: 'nao necessariamente preciso limitar a 3 por usuario... hoje 1 para um, 2 para outro, para o 3 nenhuma'): SEM teto fixo por pessoa.
//   A cota do dia (teto antiban) vai para os alertas de maior prioridade; quem recebeu ontem perde prioridade hoje (rodizio).
export const PENALIDADE_ONTEM = 25;
export const SO_REGISTRO = new Set(['justifica_tudo', 'just_zero']);
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const DDL = 'CREATE TABLE IF NOT EXISTS monitoria_experimento (periodo TEXT NOT NULL, filial TEXT NOT NULL, sup_chave TEXT NOT NULL, sup_nome TEXT, braco TEXT NOT NULL, criado_em TEXT, PRIMARY KEY (periodo, filial, sup_chave))';
export const PERIODO = 'dez26';

// sorteio estratificado: em cada filial, supervisores em ordem de um hash fixo (nome+periodo); alterna T, C, T, C...
export async function sorteia(db, refaz = false) {
  await db.prepare(DDL).run();
  const ja = await db.prepare('SELECT COUNT(*) n FROM monitoria_experimento WHERE periodo = ?').bind(PERIODO).first();
  if (Number(ja && ja.n) && !refaz) return { periodo: PERIODO, ja_sorteado: Number(ja.n) };
  if (refaz) await db.prepare('DELETE FROM monitoria_experimento WHERE periodo = ?').bind(PERIODO).run();
  // 01/12/2026 (Vitorio: 'foco no varejo... AS e apenas reativo'): so entra supervisor com a MAIORIA da equipe no varejo (canal da Gestao de Equipe)
  const { results: A } = await db.prepare("SELECT filial, rca, sup_nome FROM arvore_supervisores WHERE sup_nome IS NOT NULL AND sup_nome <> '' AND upper(sup_nome) NOT LIKE 'GERENTE%'").all();
  const canal = new Map(); try { const g = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}'); for (const [fl, L] of Object.entries(g.filiais || {})) for (const v of L || []) canal.set(fl.slice(0, 3).toUpperCase() + '|' + Number(v.rca), String(v.canal || '').toUpperCase().trim()); } catch (e) {}
  const cont = new Map(); for (const a of A || []) { const k = a.filial + '|' + a.sup_nome, o = cont.get(k) || { filial: a.filial, sup_nome: a.sup_nome, v: 0, as: 0 }; if (/^(AS|PET AS)$/.test(canal.get(a.filial + '|' + Number(a.rca)) || '')) o.as++; else o.v++; cont.set(k, o); }
  const results = [...cont.values()].filter((o) => o.v > o.as);
  const h = (s) => { let x = 2166136261; for (const ch of s) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };
  const porFil = new Map(); for (const r of results || []) { if (!porFil.has(r.filial)) porFil.set(r.filial, []); porFil.get(r.filial).push(r); }
  const st = [], resumo = {};
  for (const [f, L] of porFil) {
    L.sort((a, b) => h(sem(a.sup_nome) + PERIODO) - h(sem(b.sup_nome) + PERIODO));
    L.forEach((r, i) => { const b = i % 2 === 0 ? 'T' : 'C'; resumo[f] = resumo[f] || { T: 0, C: 0 }; resumo[f][b]++; st.push(db.prepare('INSERT OR REPLACE INTO monitoria_experimento (periodo, filial, sup_chave, sup_nome, braco, criado_em) VALUES (?,?,?,?,?,?)').bind(PERIODO, f, sem(r.sup_nome), r.sup_nome, b, new Date().toISOString())); });
  }
  for (let i = 0; i < st.length; i += 80) await db.batch(st.slice(i, i + 80));
  return { periodo: PERIODO, supervisores: st.length, por_filial: resumo };
}

let CACHE = { em: 0, m: new Map() };
export async function bracoDe(db, filial, supNome) {
  if (Date.now() - CACHE.em > 300000) {
    try { await db.prepare(DDL).run(); const { results } = await db.prepare('SELECT filial, sup_chave, braco FROM monitoria_experimento WHERE periodo = ?').bind(PERIODO).all(); CACHE = { em: Date.now(), m: new Map((results || []).map((x) => [x.filial + '|' + x.sup_chave, x.braco])) }; } catch (e) { CACHE = { em: Date.now(), m: new Map() }; }
  }
  return CACHE.m.get(String(filial || '') + '|' + sem(supNome)) || null;
}

// quantos alertas do MONITOR.IA esse celular recebeu no dia (todas as regras) - usado no rodizio (dia = ontem)
export async function enviadosHoje(db, dia, celular) {
  try { const r = await db.prepare("SELECT COUNT(*) n FROM monitoria_envios WHERE data = ? AND substr(celular, -8) = substr(?, -8) AND status = 'ENVIADO'").bind(dia, String(celular)).first(); return Number(r && r.n) || 0; } catch (e) { return 0; }
}
