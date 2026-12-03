// =========================================================================
// FICHA DO ARQUIVO
// O QUE É: auditoria somente-leitura das devoluções do mês corrente: quantas notas existem,
//          quantas já têm motivo oficial e a contagem por motivo.
// FONTE: ceven_api_devolucoes (Partner API) + devolucao_nota_motivo (motivo detalhado por nota).
//        Preserva fallback seguro se ceven_api_devolucoes ainda estiver vazia.
// REGRA: nunca inventa; nota sem motivo aparece como "pendente".
// =========================================================================
import R from '../../public/regras.js';
const cors = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export async function onRequestGet({ env }) {
  if (!env.DB) return new Response(JSON.stringify({ erro: 'banco indisponivel' }), { status: 503, headers: cors });
  const dia = R.hojeSP();
  const mes = dia.slice(0, 7);
  try {
    const [{ results: devApi }, { results: mot }] = await Promise.all([
      env.DB.prepare(
        `SELECT UPPER(filial) AS filial, numero_nota, vendedor_id, valor_total, motivo_principal
           FROM ceven_api_devolucoes
          WHERE dia >= ?`
      ).bind(mes + '-01').all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT rca, nota, motivos FROM devolucao_nota_motivo').all().catch(() => ({ results: [] })),
    ]);

    const notas = new Map();
    const rcasSet = new Set();
    for (const d of devApi || []) {
      const nota = String(d.numero_nota || '').trim();
      const rca = String(d.vendedor_id || '').trim();
      if (!nota) continue;
      if (rca) rcasSet.add(`${d.filial}|${rca}`);
      notas.set(`${rca}|${nota}`, {
        filial: d.filial,
        valor: Number(d.valor_total) || 0,
        motivo_api: d.motivo_principal || null,
      });
    }

    const motivoDe = new Map((mot || []).map((x) => [`${x.rca}|${x.nota}`, x.motivos]));
    const porMotivo = {};
    const porFilial = {};
    let valorTotal = 0;
    let resolvidas = 0;
    let zeradas = 0;

    for (const [k, n] of notas) {
      valorTotal += n.valor;
      porFilial[n.filial] = (porFilial[n.filial] || 0) + 1;
      if (!(n.valor > 0)) {
        zeradas++;
        continue;
      }
      const m = motivoDe.get(k) || n.motivo_api || null;
      if (!m) continue;
      resolvidas++;
      porMotivo[m] = (porMotivo[m] || 0) + 1;
    }

    const comValor = notas.size - zeradas;
    return new Response(JSON.stringify({
      mes,
      fonte: 'ceven_api_devolucoes',
      vendedores_com_lista_na_varredura: rcasSet.size,
      notas_no_mes: notas.size,
      notas_valor_zero_bonificacao: zeradas,
      notas_com_valor: comValor,
      motivo_consultado: resolvidas,
      pendentes: comValor - resolvidas,
      valor_total_devolvido: Math.round(valorTotal * 100) / 100,
      notas_por_filial: porFilial,
      notas_por_motivo: Object.fromEntries(Object.entries(porMotivo).sort((a, b) => b[1] - a[1])),
    }), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ erro: String(e).slice(0, 200) }), { status: 500, headers: cors });
  }
}
