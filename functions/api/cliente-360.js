// =========================================================================
// FICHA DO ARQUIVO: functions/api/cliente-360.js
//   GET /api/cliente-360?busca=texto[&filial=XXX]        -> lista de clientes (nome, codigo ou CNPJ)
//   GET /api/cliente-360?filial=XXX&cliente=COD           -> ficha completa do cliente
// O QUE E (Vitorio, 17/12/2026: "uma tela onde eu possa ver o cliente especifico e todo o historico dele, indo por filtro ou clicando nos clientes nas abas"):
//   junta TUDO que o D1 tem do cliente, sem estimar nada:
//     cadastro/rota  ceven_api_rota (ultimos 60 dias: vendedor, ordem, GPS, dias de rota)
//     pedidos        ceven_api_pedidos + ceven_api_pedidos_itens (CEVEN, item a item desde 26/11/2026)
//     historico      ficha_cliente.json (Data Lake do Drive: pedidos com itens e cortes ate 16/11/2026)
//     faturado       gerot_pedido (NFs do GEROT) e gerot_carteira (pedido pendente / bloqueado)
//     visitas        ceven_api_visitas (check-in/out, status, motivo, desde 30/11/2026)
//     devolucoes     ceven_api_devolucoes
//     produtos       ceven_cliente_produto (primeira e ultima compra de cada produto)
//     +MIX           mix_lista_mes do mes (lista congelada, D1 e CEVEN)
// So le o D1. Acesso: login da Central / senha da Diretoria, ou chave admin.
// =========================================================================
import { exigeSenhaEquipe } from '../_lib/senha_equipe.js';
import { chaveAdminOk } from '../_lib/chave_admin_jota.js';
import R from '../../public/regras.js';

const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=60' };
const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export async function onRequestGet({ request, env }) {
  if (!(await chaveAdminOk(env, request))) { const negado = await exigeSenhaEquipe(request, env, H); if (negado) return negado; }
  const db = env.DB, u = new URL(request.url), hoje = R.hojeSP();
  const filial = String(u.searchParams.get('filial') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  const cliente = String(u.searchParams.get('cliente') || '').replace(/\D/g, '');
  const busca = String(u.searchParams.get('busca') || '').trim().slice(0, 60);
  const q = async (sql, ...b) => { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (e) { return { erro: String(e.message || e).slice(0, 160) }; } };
  const ok = (x) => (Array.isArray(x) ? x : []);
  const d60 = somaDias(hoje, -60);

  // ---------- BUSCA ----------
  if (!cliente) {
    if (busca.length < 3) return new Response(JSON.stringify({ erro: 'digite 3 letras ou mais (nome, código ou CNPJ)' }), { status: 400, headers: H });
    const dig = busca.replace(/\D/g, '');
    const L = await q(`SELECT filial, codigo_cliente cliente, MAX(fantasia) nome, MAX(cnpj) cnpj, MAX(vendedor_id) rca, MAX(dia) ult_rota
        FROM ceven_api_rota WHERE dia >= ? ${filial ? 'AND filial = ?' : ''}
          AND (UPPER(fantasia) LIKE ? ${dig.length >= 3 ? 'OR codigo_cliente = ? OR cnpj LIKE ?' : ''})
        GROUP BY 1, 2 ORDER BY nome LIMIT 40`,
      ...[d60, ...(filial ? [filial] : []), `%${busca.toUpperCase()}%`, ...(dig.length >= 3 ? [dig, `${dig}%`] : [])]);
    return new Response(JSON.stringify({ busca, resultados: ok(L) }), { headers: H });
  }
  if (!filial) return new Response(JSON.stringify({ erro: 'informe a filial' }), { status: 400, headers: H });

  // ---------- FICHA ----------
  const rota = ok(await q(`SELECT dia, vendedor_id rca, ordem, cnpj, fantasia, latitude, longitude, data_ultima_compra
      FROM ceven_api_rota WHERE filial = ? AND codigo_cliente = ? AND dia >= ? ORDER BY dia DESC`, filial, cliente, d60));
  const fichaRow = ok(await q('SELECT json, em FROM ficha_cliente WHERE filial = ? AND id_cliente = ?', filial, cliente))[0];
  let ficha = null; try { ficha = fichaRow ? JSON.parse(fichaRow.json) : null; } catch {}
  const cnpj = String((rota[0] && rota[0].cnpj) || (ficha && ficha.cnpj) || '').replace(/\D/g, '');

  const [ped, vis, gp, cart, dev, prod, mix] = await Promise.all([
    q(`SELECT numero, dia, vendedor_id rca, status, valor_digitado, valor_faturado, qtd_itens, skus_distintos, motivo_bloqueio
        FROM ceven_api_pedidos WHERE filial = ? AND (codigo_cliente = ? ${cnpj ? 'OR cnpj = ?' : ''}) ORDER BY dia DESC, numero DESC LIMIT 120`, ...[filial, cliente, ...(cnpj ? [cnpj] : [])]),
    q(`SELECT dia, vendedor_id rca, na_rota, status, checkin_horario, checkout_horario, distancia_metros, motivo_nao_venda, observacao_nao_venda
        FROM ceven_api_visitas WHERE filial = ? AND codigo_cliente = ? ORDER BY dia DESC LIMIT 120`, filial, cliente),
    q('SELECT data, pedido, nf, rca, dados FROM gerot_pedido WHERE filial = ? AND cliente = ? ORDER BY data DESC LIMIT 60', filial, cliente),
    cnpj ? q('SELECT pedido, entrada, rca, status, situacao, motivo, valor, itens, fornecedores FROM gerot_carteira WHERE filial = ? AND cnpj = ? ORDER BY entrada DESC LIMIT 30', filial, cnpj) : [],
    q('SELECT dia, numero_nota, vendedor_id rca, pedido_origem, valor_total, motivo_principal, qtd_itens FROM ceven_api_devolucoes WHERE filial = ? AND codigo_cliente = ? ORDER BY dia DESC LIMIT 30', filial, cliente),
    cnpj ? q('SELECT codigo_produto, fornecedor, primeira, ultima FROM ceven_cliente_produto WHERE filial = ? AND cnpj = ? ORDER BY ultima DESC', filial, cnpj) : [],
    cnpj ? q('SELECT fonte, ordem, codigo_produto, fornecedor, n_vizinhos, universo, capturado_em FROM mix_lista_mes WHERE mes = ? AND filial = ? AND cnpj = ? ORDER BY fonte, ordem', hoje.slice(0, 7), filial, cnpj) : [],
  ]);
  // itens dos pedidos do CEVEN (desde 26/11/2026)
  const nums = ok(ped).map((p) => p.numero);
  let itens = [];
  if (nums.length) itens = ok(await q(`SELECT numero, codigo_produto, descricao, fornecedor, qt_pedida, qt_faturada, qt_cortada, valor, motivo_corte
      FROM ceven_api_pedidos_itens WHERE filial = ? AND numero IN (${nums.slice(0, 90).map(() => '?').join(',')})`, filial, ...nums.slice(0, 90)));
  const porPed = new Map(); for (const i of itens) { if (!porPed.has(i.numero)) porPed.set(i.numero, []); porPed.get(i.numero).push(i); }
  // nome dos produtos: itens do CEVEN + historico do Drive
  const nomes = {}; for (const i of itens) if (i.descricao) nomes[i.codigo_produto] = i.descricao;
  for (const p of (ficha && ficha.ped) || []) for (const i of p.itens || []) if (i.cod && i.d && !nomes[i.cod]) nomes[i.cod] = i.d;
  const gerot = ok(gp).map((r) => { let d = {}; try { d = JSON.parse(r.dados || '{}'); } catch {} return { data: r.data, pedido: r.pedido, nf: r.nf, rca: r.rca, valor: d['Valor'] ?? d['Faturado líquido (R$)'] ?? d['valor'] ?? null, dados: d }; });

  const out = {
    filial, cliente, cnpj: cnpj || null, hoje,
    nome: (rota[0] && rota[0].fantasia) || (ficha && ficha.nome) || null,
    rota: { ultima: rota[0] || null, dias: rota.map((r) => r.dia), vendedores: [...new Set(rota.map((r) => String(r.rca)))] },
    pedidos_ceven: ok(ped).map((p) => ({ ...p, itens: porPed.get(p.numero) || [] })),
    historico_drive: ficha ? { ate: fichaRow.em, pedidos: ficha.ped || [] } : null,
    gerot_nf: gerot, carteira: ok(cart), visitas: ok(vis), devolucoes: ok(dev),
    produtos: ok(prod).map((p) => ({ ...p, nome: nomes[p.codigo_produto] || null })),
    mix: ok(mix).map((m) => ({ ...m, nome: nomes[m.codigo_produto] || null })),
    fontes: { pedidos_ceven_desde: '2026-11-26', visitas_desde: '2026-11-30', historico_drive_ate: fichaRow ? fichaRow.em : null },
    erros: [ped, vis, gp, cart, dev, prod, mix].filter((x) => x && x.erro).map((x) => x.erro),
  };
  return new Response(JSON.stringify(out), { headers: H });
}
