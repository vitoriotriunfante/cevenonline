// =========================================================================
// FICHA: functions/_lib/monitoria/cerebro_resposta.js   (Vitorio, 09/12/2026: "pq nao perguntou pq ele nao vendeu para ele registrar escrito e via audio?")
// Depois do toque do cerebro, o vendedor responde (texto ou audio transcrito) por que os clientes nao compraram.
// O bot.js chama capturaResposta antes de qualquer outra resposta: se houve toque CEREBRO:vendedor ENVIADO para esse celular nas ultimas 4 h
// e ele ainda nao respondeu, a mensagem (que nao seja comando curto: numero, "menu", "hoje"...) e gravada em cerebro_respostas
// e repassada ao supervisor dele. Uma resposta por toque; o resto segue o fluxo normal do JOTA.
// =========================================================================
import { cotaEnvio } from '../jota/base.js';
import R from '../../../public/regras.js';

const DDL = 'CREATE TABLE IF NOT EXISTS cerebro_respostas (n INTEGER PRIMARY KEY AUTOINCREMENT, dia TEXT, filial TEXT, rca TEXT, celular TEXT, nome TEXT, texto TEXT, audio INTEGER, envio_em TEXT, em TEXT, repassado TEXT)';
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const mesmoNome = (a, b) => { const A = norm(a).split(' '), B = norm(b).split(' '); if (!A[0] || !B[0]) return false; return norm(a) === norm(b) || (A[0] === B[0] && A.length > 1 && B.length > 1 && A[1] === B[1]); };

export async function capturaResposta(env, c, cel, texto, audio) {
  const db = env.DB;
  if (!db || !c || c.papel !== 'vendedor' || !texto) return null;
  const t = String(texto).trim();
  // 10/12/2026: agradecimento, "vamos atras", pergunta ao JOTA (com ?) ou item do menu nao sao resposta
  if (!audio && (t.length < 12 || /^\d+$/.test(t) || /\?/.test(t) || /^(menu|hoje|oi|ola|bom dia|boa tarde|boa noite|ok|blz|beleza|valeu|vamos|bora|curva|sugest|meus? lances|liga|mix|meta|positiv|fatur|como estou)/i.test(t) || /obrigad|valeu|tmj/i.test(t))) return null;
  const env0 = await db.prepare("SELECT enviado_em, filial, rca FROM monitoria_envios WHERE celular = ? AND regra_id = 'CEREBRO:vendedor' AND status = 'ENVIADO' AND texto_preview LIKE '%Me responda%' AND enviado_em >= ? ORDER BY enviado_em DESC LIMIT 1")
    .bind(cel, new Date(Date.now() - 4 * 3600e3).toISOString()).first().catch(() => null);
  if (!env0) return null;
  await db.prepare(DDL).run();
  const ja = await db.prepare('SELECT 1 FROM cerebro_respostas WHERE celular = ? AND envio_em = ?').bind(cel, env0.enviado_em).first();
  if (ja) return null;
  const dia = R.hojeSP();
  const ins = await db.prepare('INSERT INTO cerebro_respostas (dia, filial, rca, celular, nome, texto, audio, envio_em, em) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(dia, env0.filial, env0.rca, cel, c.nome, t.slice(0, 2000), audio ? 1 : 0, env0.enviado_em, new Date().toISOString()).run();
  // repassa ao supervisor (Gestao de Equipe -> contato do supervisor)
  let rep = 'sem supervisor';
  try {
    const g = JSON.parse(((await db.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id = 1').first()) || {}).conteudo_json || '{}');
    let sup = null;
    for (const [k, L] of Object.entries(g.filiais || {})) if (k.split('_')[0].toUpperCase() === env0.filial) for (const v of L || []) if (v && String(Number(v.rca)) === String(Number(env0.rca))) sup = v.supervisor;
    const { results } = await db.prepare("SELECT celular, nome FROM bot_contatos WHERE ativo = 1 AND COALESCE(situacao, 'ativo') = 'ativo' AND papel = 'supervisor' AND upper(substr(filial, 1, 3)) = ?").bind(env0.filial).all();
    const s = sup ? (results || []).find((x) => mesmoNome(x.nome, sup)) : null;
    if (s) {
      const msg = `📝 *${env0.rca} - ${c.nome}* respondeu por que os clientes não compraram hoje${audio ? ' (áudio)' : ''}:\n\n"${t.slice(0, 1200)}"`;
      const cota = await cotaEnvio(env, s.celular, { manual: true });
      if (cota.ok) { const rt = await R.enviarTexto(R.evoCfg(env), s.celular, msg); rep = rt && rt.ok ? 'ENVIADO ' + s.nome : 'ERRO'; if (rt && rt.ok) await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'cerebro_resposta')").bind(s.celular, s.nome, msg).run().catch(() => {}); }
      else rep = 'COTA';
    }
  } catch (e) { rep = 'ERRO ' + String(e.message || e).slice(0, 60); }
  await db.prepare('UPDATE cerebro_respostas SET repassado = ? WHERE n = ?').bind(rep, ins.meta && ins.meta.last_row_id).run().catch(() => {});
  return `✅ Registrei sua resposta${audio ? ' do áudio' : ''}${/^ENVIADO/.test(rep) ? ' e já passei para o seu supervisor' : ''}. Obrigado! Bora recuperar esses clientes amanhã. 💪`;
}
