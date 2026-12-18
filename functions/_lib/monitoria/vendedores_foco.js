// =========================================================================
// FICHA: functions/_lib/monitoria/vendedores_foco.js   (Vitorio, 01/12/2026: 'agora e com o que temos hoje'; 'personalizado... hoje um, amanha outro')
// O QUE E: mensagem proativa da manha para VENDEDORES, dentro da cota antiban que ja existe (TETO_PESSOAS do dia), sem tirar a vez dos supervisores:
//   - so vendedor de VAREJO, ativo no Jota, de supervisor do grupo TRATAMENTO do experimento (o controle nao recebe nada); PJ fora;
//   - prioridade: pior conversao de visita nos ultimos 5 dias uteis (fato_visita); quem recebeu ontem fica para depois (rodizio);
//   - quantidade: a folga da cota menos uma reserva para os alertas dos supervisores; poucos por rodada (cron a cada 5 min, 07h30-09h30);
//   - texto: o momento 'plano' do Jota (rota de hoje + clientes de foco), o mesmo que ele recebe ao dizer bom dia.
// Registro: monitoria_envios regra 'VENDEDOR:foco' (entra no funil) + bot_msgs tipo 'proativo_foco'.
// =========================================================================
import { cotaEnvio, TETO_PESSOAS } from '../jota/base.js';
import R from '../../../public/regras.js';
import { podeVendedor } from './regra_proativo.js';

const RESERVA_SUP = 20, POR_RODADA = 3, REGRA = 'VENDEDOR:foco';

export async function executarFocoVendedores(env, origin) {
  const db = env.DB, rl = R.relogioSP(), hoje = rl.dia, dw = new Date(hoje + 'T12:00:00Z').getUTCDay(), min = rl.h * 60 + rl.m;
  if (dw < 1 || dw > 5 || min < 7 * 60 + 30 || min > 9 * 60 + 30) return { pulado: 'fora da janela' };
  const ligado = await db.prepare("SELECT valor FROM config_flags WHERE chave = 'monitoria_vendedor_foco'").first().catch(() => null);
  if (ligado && /^(off|0|nao)$/i.test(String(ligado.valor || ''))) return { pulado: 'desligado' };
  const usados = await db.prepare('SELECT COUNT(DISTINCT celular) n FROM wa_cota WHERE dia = ?').bind(hoje).first().catch(() => ({ n: 0 }));
  const folga = Number(env.WA_TETO_PESSOAS || TETO_PESSOAS) - Number(usados && usados.n || 0) - RESERVA_SUP;
  if (folga <= 0) return { pulado: 'sem folga na cota', usados: usados && usados.n };
  const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const { results: C } = await db.prepare(`SELECT c.celular, c.nome, c.filial, CAST(c.rca AS INTEGER) rca, a.sup_nome,
      (SELECT ROUND(1.0 * SUM(CASE WHEN f.visitou = 1 AND f.converteu = 1 THEN 1 ELSE 0 END) / NULLIF(SUM(f.visitou), 0), 3) FROM fato_visita f WHERE f.filial = c.filial AND CAST(f.rca AS INTEGER) = CAST(c.rca AS INTEGER) AND f.dia >= date(?, '-8 days')) conv
    FROM bot_contatos c
    JOIN arvore_supervisores a ON a.filial = c.filial AND CAST(a.rca AS INTEGER) = CAST(c.rca AS INTEGER)
    JOIN monitoria_experimento x ON x.periodo = 'dez26' AND x.filial = a.filial AND x.braco = 'T' AND x.sup_chave = upper(a.sup_nome)
    WHERE c.papel = 'vendedor' AND c.ativo = 1 AND COALESCE(c.situacao, 'ativo') = 'ativo' AND c.rca IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM vendedor_pj p WHERE p.ativo = 1 AND p.filial = c.filial AND p.rca = CAST(c.rca AS INTEGER))
      AND NOT EXISTS (SELECT 1 FROM monitoria_envios e WHERE e.regra_id = ? AND e.data IN (?, ?) AND substr(e.celular, -8) = substr(c.celular, -8))
    ORDER BY conv IS NULL, conv ASC LIMIT ?`).bind(hoje, REGRA, hoje, ontem, Math.min(POR_RODADA, folga)).all();
  if (!(C || []).length) return { pulado: 'ninguem na fila' };
  const { criaBase } = await import('../jota/fontes.js'), { carregaEscopo } = await import('../jota/escopo.js'), MO = await import('../jota/respostas/momentos.js');
  const out = [];
  for (const v of C) {
    let status = 'ERRO', texto = '', motivo = null;
    const pode = await podeVendedor(db, { celular: v.celular, filial: v.filial, rca: v.rca, tipo: 'abertura' });
    if (!pode.ok) { if (pode.espera) continue; status = 'ADIADO'; motivo = pode.motivo; }
    else try {
      const B = criaBase(origin, env), c = { celular: v.celular, nome: v.nome, papel: 'vendedor', filial: v.filial, rca: String(v.rca) };
      const Ev = await carregaEscopo(B, { nome: v.nome, filiais: [v.filial], grupo: null, supervisor: null, rca: String(v.rca), nacional: false });
      const m = await MO.respMomento(B, c, Ev, 'plano');
      texto = m && m.texto ? String(m.texto) : '';
      if (!texto) status = 'SEM_TEXTO';
      else {
        const cota = await cotaEnvio(env, v.celular, { manual: true });
        if (!cota.ok) { status = 'BLOQUEADO_COTA'; motivo = 'cota do dia (wa_teto) esgotada'; }
        else { const rt = await R.enviarTexto(R.evoCfg(env), v.celular, texto); status = rt && rt.ok ? 'ENVIADO' : 'ERRO'; if (status !== 'ENVIADO') motivo = String((rt && rt.erro) || 'falha no envio').slice(0, 160); if (status === 'ENVIADO') await db.prepare("INSERT INTO bot_msgs (celular, nome, direcao, texto, tipo) VALUES (?, ?, 'out', ?, 'proativo_foco')").bind(v.celular, v.nome, texto.slice(0, 2500)).run().catch(() => {}); }
      }
    } catch (e) { status = 'ERRO'; motivo = String(e && e.message || e).slice(0, 160); }
    await db.prepare('INSERT INTO monitoria_envios (regra_id, data, celular, destino_real, papel, filial, rca, modo, texto_preview, bonequinho, status, enviado_em, motivo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(REGRA, hoje, v.celular, v.nome, 'vendedor', v.filial, String(v.rca), 'PILOTO', texto.slice(0, 1800), 'conv5d:' + (v.conv == null ? '-' : v.conv), status, new Date().toISOString(), motivo).run().catch(() => {});
    out.push({ rca: v.rca, filial: v.filial, status });
  }
  return { folga, enviados: out.filter((x) => x.status === 'ENVIADO').length, out };
}
