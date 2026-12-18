// =========================================================================
// FICHA DO ARQUIVO
// O QUE É: detecta e registra lances (gols, cartões, pênaltis, impedimentos, defesas, hat-trick,
//          gol contra) de TODOS os vendedores de TODAS as 11 filiais, SEM depender de nenhuma TV
//          estar aberta num navegador. Replica no servidor a mesma lógica de vend()+calcAlertas()
//          que já existe em public/tvapp.html/matrizapp.html — ver REGRAS_CFTV/LIVRO_DE_REGRAS_CFTV.md
//          pro catálogo completo de lances (G01-G12, V01-V03, A01, P01-P02, I01-I02, D01).
// POR QUE EXISTE (achado 29/09/2026): a detecção só rodava no JavaScript da TV a cada 90s — se a
//          aba ficasse em background (Chrome suspende `setInterval` de abas inativas) ou nenhuma
//          TV estivesse aberta numa filial, os lances simplesmente paravam de ser detectados.
//          Vitório às 14h49: "to aqui assistindo a TV de API e não tá tendo gol nenhum" — último
//          lance registrado era das 11:47, quase 3h parado.
// PRIORIDADE (decisão do Vitório, 29/09/2026): "quero de 5 em 5 minutos" — separado do WhatsApp e
//          dos outros crons da TV, escalonado pra nunca coincidir, respeitando o lock global
//          (cron-lock.js) — pula o ciclo se o WhatsApp estiver ativo.
// COMO: chama /api/tv-vendedor?filial=X&id=Y pra cada RCA (mesmo endpoint que a TV já usa —
//          reaproveita toda a lógica de historico-cliente/dobrouMix/bonificacao já testada, não
//          reimplementa), calcula os lances com a mesma função de tvapp.html, e grava via o mesmo
//          POST /api/tv-lances que a TV usaria (INSERT OR IGNORE — nunca duplica lance).
// LOTE: 15 vendedores em paralelo por vez (tv-vendedor.js já faz várias chamadas internas por
//          vendedor — mais pesado que roteiro-hoje/produtividade sozinhos).
// REGRA: nunca inventa dado. RCA sem resposta simplesmente não gera lance nesse ciclo.
// =========================================================================

const LOTE = 3; // 3 vendedores em paralelo; com central=1 so o historico dos positivados vai ao CEVEN (no maximo 2 simultaneas por vendedor = 6)
const CAMPO = R.CANAIS_VAREJO;
const DIAS_PENALTI_ESTOQUE = 30, DIAS_PENALTI_FECHADO = 45;
const FRESCOR_MAX_MIN = 30; // só considera lance de horário "novo" se detectado nos últimos 30min

function agoraSP() { const c = R.relogioSP(); return { dia: c.dia, h: c.h, m: c.m, hms: c.hms, agoraMin: c.min }; }

function diasDesde(dataISO, hojeISO) {
  if (!dataISO || +dataISO.slice(0, 4) < 2000) return null;
  const a = Date.UTC(...hojeISO.split('-').map((x, i) => (i === 1 ? +x - 1 : +x)));
  const b = Date.UTC(...dataISO.split('-').map((x, i) => (i === 1 ? +x - 1 : +x)));
  return Math.round((a - b) / 86400000);
}

function diasUteisMes(hojeISO) {
  const [ano, mes] = hojeISO.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  let totalUteis = 0, uteisAteHoje = 0;
  const hoje = +hojeISO.split('-')[2];
  for (let dia = 1; dia <= ultimoDia; dia++) {
    const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6) {
      totalUteis++;
      if (dia <= hoje) uteisAteHoje++;
    }
  }
  return { totalUteis, uteisAteHoje };
}

function distanciaM(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v == null || isNaN(v))) return null;
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// IMPEDIMENTO POR GPS (auditoria de 05/10/2026, pedido do Vitorio): o check-out so vira Impedimento quando o dado e CONFIAVEL.
// Medido em 219 visitas de hoje: 49% dos check-outs vinham com ponto-padrao (o mesmo ponto em 55 visitas de 8 filiais, a centenas de km),
// e os que sobravam entre 5 e 20 km eram posicao parada/aproximada do palm (ex.: dois clientes diferentes com o MESMO check-out) ou
// coordenada de cadastro errada (check-out igual ao de outro vendedor, a 600 m). Valia -5 pontos na liga. Regra nova:
//   1) distancia entre 500 m e 5 km (acima disso e GPS aproximado/ponto-padrao, nao e o vendedor longe do cliente);
//   2) o ponto de check-out NAO pode se repetir (+-100 m) em outra visita do mesmo vendedor (repetido = GPS parado na ultima posicao).
const IMP_GPS_MIN_M = 500, IMP_GPS_MAX_M = 5000, IMP_GPS_REPETIDO_M = 100;
// PONTOS DA EMPRESA (confirmado pelo Vitorio em 05/10/2026 abrindo o pino do check-out no CEVEN: "deu na Triunfante"): quando o app nao
// capta o GPS do vendedor, o CEVEN grava o ENDERECO DA EMPRESA como posicao do check-out. 55 check-outs de 24 vendedores de 8 filiais
// em (-23,2493 / -45,9245) = Rua Miracema, Sao Jose dos Campos; outro ponto da empresa: Campinas.
// Check-out nesses pontos = GPS NAO CAPTURADO: nunca e Impedimento nem punicao (o vendedor nao tem culpa do aparelho/app).
// Confirmados pelo Vitorio (05/10/2026, vendo no mapa): A = Rua Miracema/SJC e C = Campinas sao Triunfante. Cascavel, Cruzeiro e Lins
// (pontos repetidos) NAO sao da empresa ('alguma casa', 'estranho'): ficam fora; sao tratados so pela regra de ponto repetido.
const PONTOS_EMPRESA_GPS = [[-23.2493, -45.9245], [-22.8952, -47.0475]];
const PONTO_EMPRESA_RAIO_M = 1000;
function checkoutNoPontoDaEmpresa(c) {
  return PONTOS_EMPRESA_GPS.some((p) => distanciaM(c.checkout_lat, c.checkout_lon, p[0], p[1]) <= PONTO_EMPRESA_RAIO_M);
}
function impedimentoGpsConfiavel(v, c, distM) {
  if (distM == null || !(distM > IMP_GPS_MIN_M && distM <= IMP_GPS_MAX_M)) return false;
  if (checkoutNoPontoDaEmpresa(c)) return false; // o CEVEN gravou o endereco da empresa no lugar do GPS
  const repetidos = (v.cl || []).filter((x) => x.checkout_lat && x.checkout_lon && x.checkout_lat !== 0 &&
    distanciaM(x.checkout_lat, x.checkout_lon, c.checkout_lat, c.checkout_lon) <= IMP_GPS_REPETIDO_M).length;
  return repetidos < 2; // 1 = so a propria visita; 2 ou mais = o mesmo ponto em varias visitas
}

function horariosCheckinDoDia(cl) {
  if (!Array.isArray(cl)) return [];
  return cl
    .filter((c) => ['POSITIVADO', 'EFETIVADO'].includes(c.status) && c.checkin_horario)
    .map((c) => {
      const [h, m] = String(c.checkin_horario).split(':').map(Number);
      if (Number.isNaN(h) || Number.isNaN(m)) return null;
      return { horaMin: h * 60 + m, hora: h, hms: c.checkin_horario, valor: c.valor_ultima || null };
    })
    .filter(Boolean)
    .sort((a, b) => a.horaMin - b.horaMin);
}

// Mesma lógica de vend() em tvapp.html: transforma resposta de /api/tv-vendedor no objeto usado
// por calcAlertas.
import { CEVEN_APP_SECRET } from './cron-varredura-central.js';
import { garanteTabelasPedido, gravaStatusPedidos, rcaDoPedido } from '../_lib/pedido_status.js';
import { qualificaGol, carteiraEfetiva } from '../_lib/qualificacao_gol.js';
import { garanteArvore } from '../_lib/arvore_ceven.js';
import { ehRepresentante } from '../_lib/participacao.js';   // representante nao e monitorado (12/10/2026)
import { ehFeriado, ehFimDeSemana } from '../_lib/feriados.js';
import { rodaAgora, freioCusto } from '../_lib/horario_reduzido.js';   // custo Cloudflare: fora do horario, 1 rodada a cada 30 min (25/10/2026)
import R from '../../public/regras.js'; // regras unicas (public/regras.js)
// Prova do gol de cliente: pedido de hoje (numero, status, valor) e, na dobradinha, os pedidos reais de cada quinzena do mes
function provaPedidoHoje(c) {
  const p = c && c.pedidoHoje;
  return p && p.num ? `PEDIDO DE HOJE: ${p.num} · ${p.status_pedido || 'sem status'} · ${brl(p.valor)}` : '';
}
function provaQuinzenas(c) {
  const q = c && c.quinzenas;
  if (!q) return '';
  const fmt = (g) => `${brl(g.valor)} (${g.pedidos.map((p) => p.data.slice(8, 10) + '/' + p.data.slice(5, 7) + ' ped ' + p.num + ' ' + brl(p.valor)).join('; ') || 'sem pedido'})`;
  return `QUINZENAS: total ${brl(q.q1.valor + q.q2.valor)} · 1a ${fmt(q.q1)} · 2a ${fmt(q.q2)}`;
}
// Nivel (bronze a platina) do gol que nao e de um cliente so: usa as industrias de TODOS os pedidos do vendedor no dia
const provaQ = (v) => (qualificaGol(v.carteira, { industrias: v.industriasDia, categorias: v.categoriasDia }) || {}).texto;
// 11/12/2026 (Vitorio: "essa merda vale premio"): desde 12/11 a lista de industrias nao vinha mais e NENHUM lance ganhou o extra por um mes.
// Fonte agora: os PEDIDOS DO CEVEN com os itens (Partner -> ceven_api_pedidos_itens, gravados ao longo do dia), industria = fornecedor do item
// com valor > 0 (bonificacao R$ 0 nao conta). GEROT so na auditoria da noite.
// Gol do dia (Super Pedido, Goleada...): industrias de TODOS os pedidos do vendedor no dia (uniao dos fornecedores).
async function enriqueceIndustrias(env, filial, vs, dia) {
  const porPed = new Map(), porVend = new Map();
  const r = await env.DB.prepare(`SELECT i.numero, p.vendedor_id, i.fornecedor, SUM(i.valor) v FROM ceven_api_pedidos_itens i
    JOIN ceven_api_pedidos p ON p.filial = i.filial AND p.numero = i.numero
    WHERE i.filial = ? AND i.dia = ? AND i.valor > 0 AND i.fornecedor IS NOT NULL AND i.fornecedor <> '' GROUP BY 1, 2, 3`).bind(filial, dia).all().catch(() => ({ results: [] }));
  for (const x of r.results || []) {
    const k = String(x.numero), it = { n: String(x.fornecedor), v: Math.round(Number(x.v) * 100) / 100 };
    (porPed.get(k) || porPed.set(k, []).get(k)).push(it);
    const kv = String(Number(x.vendedor_id)), m = porVend.get(kv) || porVend.set(kv, new Map()).get(kv);
    m.set(it.n, (m.get(it.n) || 0) + it.v);
  }
  let n = 0;
  for (const v of vs) {
    for (const c of v.cl || []) {
      if ((c.industrias && c.industrias.length) || !(c.pedidoHoje && c.pedidoHoje.num)) continue;
      const lista = porPed.get(String(c.pedidoHoje.num));
      if (lista && lista.length) { c.industrias = lista.sort((a, b) => b.v - a.v); n++; }
    }
    if (!(v.industriasDia && v.industriasDia.length)) {
      const m = porVend.get(String(Number(v.id)));
      if (m && m.size) v.industriasDia = [...m.entries()].map(([nome, val]) => ({ n: nome, v: Math.round(val * 100) / 100 })).sort((a, b) => b.v - a.v);
    }
  }
  // Durante o dia a fonte e o CEVEN (Vitorio, 11/12/2026: "pode usar o Gerot para a auditoria a noite... durante o dia e o CEVEN").
  // Pedido que ainda nao chegou pela Partner fica sem nivel nesta rodada e entra na proxima (o lance nasce de novo com a prova completa).
  return n;
}
const comQ = (v, p) => [p, provaQ(v)].filter(Boolean).join(' | ');
function vend(id, canal, sup, d, carteira) {
  const cl = Array.isArray(d.clientes) ? d.clientes : null;
  const st = (s) => (cl ? cl.filter((c) => s.includes(c.status)).length : null);
  // 20/10/2026: visitas = check-in do roteiro (o campo visitas_na_rota da produtividade NAO entra). O cartao e conferido no roteiro AO VIVO do CEVEN em /api/tv-lances antes de gravar.
  const feitasRot = cl ? cl.filter((c) => !['AGENDADO', 'ABERTO'].includes(c.status)).length : null;
  const feitas = feitasRot;   // visitas = check-ins do roteiro; o cartao ainda e conferido no CEVEN ao vivo antes de gravar (/api/tv-lances)
  const campo = CAMPO.includes(canal);
  return {
    id, nome: d.nome, canal, sup: sup || '',     carteira: carteiraEfetiva(carteira, cl), campo, cl,
    industriasDia: Array.isArray(d.industrias_dia) ? d.industrias_dia : null, categoriasDia: Array.isArray(d.categorias_dia) ? d.categorias_dia : null,
    meta: num(d.meta_fat), fat: num(d.faturado),
    devolucoesHoje: Array.isArray(d.devolucoes_hoje) ? d.devolucoes_hoje : [],
    dig: num(d.dig_hoje), pos: num(d.pos_hoje),
    feitas, comVenda: st(['POSITIVADO', 'EFETIVADO']),
    temRota: !!(cl && cl.length)
  };
}
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

// Mesma lógica de calcAlertas() em tvapp.html/matrizapp.html — ver ficha do arquivo.
// PROVA DO LANCE (decisao do Vitorio, 05/10/2026): lance sem prova nao pode ser auditado. O lance do vendedor nasce de um numero do dia
// (visitas, digitado, devolucao...) e esse numero vai gravado em obs, para a auditoria conferir depois com o CEVEN.
const provaVisita = (c, txt) => [`check-in ${c.checkin_horario || 'sem hora'}`, `check-out ${c.checkout_horario || 'sem hora'}`, `tempo ${c.tempo_visita || 'sem dado'}`, txt].join(' | ').slice(0, 300);
const brl = (x) => 'R$ ' + Math.round(x || 0).toLocaleString('pt-BR');
function calcAlertas(vs, t) {
  const fuso1h = false; // aqui roda por filial; fuso1h é decidido por chamada (ver loop principal)
  const out = [];
  vs.forEach((v) => {
    if (!v.cl) return;
    const minSuper = ['AS', 'PET AS'].includes(v.canal) ? 75000 : 15000; // AS tem pedido muito maior: R$ 75.000 no dia (Varejo R$ 15.000)
    if ((v.dig || 0) >= minSuper) out.push({ chave: `gol_super|${v.id}`, nivel: 'gol', v, prova: comQ(v, `digitado do dia ${brl(v.dig)} (minimo R$ ${minSuper.toLocaleString('pt-BR')})`) });

    const checkins = horariosCheckinDoDia(v.cl);
    const ultimoCheckin = checkins.length ? checkins[checkins.length - 1] : null;
    if (ultimoCheckin && t.agoraMin - ultimoCheckin.horaMin <= FRESCOR_MAX_MIN) {
      const limiteRelampago = v.fuso1h ? 10 : 9;
      if (ultimoCheckin.hora < limiteRelampago) out.push({ chave: `gol_relampago|${v.id}`, nivel: 'gol', v, prova: comQ(v, `check-in as ${ultimoCheckin.hms} (antes das ${limiteRelampago}h)`) });
      // Acrescimos: check-in entre 16h30 e 18h00 (17h30 e 19h00 no fuso: TCG, MCD, TCA). Depois do limite NAO e aceito: ninguem trabalha fora do horario (Vitorio, 06/10/2026)
      const acrIni = (v.fuso1h ? 17 : 16) * 60 + 30, acrFim = (v.fuso1h ? 19 : 18) * 60;
      if (ultimoCheckin.horaMin >= acrIni && ultimoCheckin.horaMin <= acrFim) out.push({ chave: `gol_acrescimos|${v.id}`, nivel: 'gol', v, prova: comQ(v, `check-in as ${ultimoCheckin.hms} (janela ${Math.floor(acrIni / 60)}h${String(acrIni % 60).padStart(2, '0')} ate ${acrFim / 60}h00)`) });
    }
    // HAT-TRICK = 3 VENDAS SEGUIDAS (Vitorio, 08/10/2026: "nao precisa ser em 2 horas, tem que ser 3 vendas seguidas"): 3 visitas CONSECUTIVAS do dia, todas com venda, sem visita sem venda no meio. Vale o dia todo.
    {
      const visitas = (v.cl || []).filter((c) => !['AGENDADO', 'ABERTO'].includes(c.status) && c.checkin_horario).map((c) => {
        const [h, m] = String(c.checkin_horario).split(':').map(Number);
        return Number.isNaN(h) || Number.isNaN(m) ? null : { horaMin: h * 60 + m, hms: c.checkin_horario, venda: ['POSITIVADO', 'EFETIVADO'].includes(c.status) };
      }).filter(Boolean).sort((a, b) => a.horaMin - b.horaMin);
      for (let i = 0; i + 2 < visitas.length; i++) {
        if (visitas[i].venda && visitas[i + 1].venda && visitas[i + 2].venda && t.agoraMin >= visitas[i + 2].horaMin) {
          const janelaMin = visitas[i + 2].horaMin - visitas[i].horaMin;
          out.push({ chave: `gol_hattrick|${v.id}|${visitas[i + 2].hms}`, nivel: 'hattrick', v, prova: comQ(v, `3 vendas seguidas (3 check-ins em ${janelaMin} min): ${visitas[i].hms}, ${visitas[i + 1].hms}, ${visitas[i + 2].hms}`) });
          break;
        }
      }
    }
    if ((v.meta || 0) > 0 && ultimoCheckin && t.agoraMin - ultimoCheckin.horaMin <= FRESCOR_MAX_MIN) {
      const { totalUteis, uteisAteHoje } = diasUteisMes(t.dia);
      const metaDiaria = totalUteis > 0 ? (v.meta / totalUteis) * uteisAteHoje : 0;
      if (metaDiaria > 0 && (v.dig || 0) >= metaDiaria && ultimoCheckin.hora < 14) out.push({ chave: `gol_meta1t|${v.id}`, nivel: 'gol', v, prova: comQ(v, `digitado ${brl(v.dig)} >= meta proporcional do dia ${brl(metaDiaria)}; check-in as ${ultimoCheckin.hms}`) });
    }
    if ((v.feitas || 0) >= 8 && v.comVenda != null) {
      const txConv = v.feitas > 0 ? (v.comVenda / v.feitas) * 100 : 0;
      if (txConv >= 50) out.push({ chave: `gol_conversao|${v.id}`, nivel: 'gol', v, prova: comQ(v, `${v.comVenda} com venda em ${v.feitas} visitas = ${Math.round(txConv)}%`) });
    }
    // Goleada = 10 ou mais CLIENTES positivados, comprovados na rota (status POSITIVADO/EFETIVADO). A contagem de pedidos do CEVEN (positivacao) NAO prova clientes:
    // 06/10/2026, MCD 420: 12 pedidos de R$ 164 em media, 0 visitas, 0 clientes positivados na rota.
    if ((v.comVenda || 0) >= 10) out.push({ chave: `gol_goleada|${v.id}`, nivel: 'gol', v, prova: comQ(v, `${v.comVenda} clientes positivados na rota (${v.pos || 0} pedidos, digitado ${brl(v.dig)})`) });
    if ((v.meta || 0) > 0 && (v.fat || 0) >= v.meta) out.push({ chave: `gol_campeao|${v.id}|${t.dia.slice(0, 7)}`, nivel: 'gol', v, prova: `faturado do mes ${brl(v.fat)} >= meta ${brl(v.meta)}` });

    (v.devolucoesHoje || []).forEach((dv) => {
      if (!dv.nota) return;
      // so DEVOLUCAO REGISTRADA HOJE vira lance (regulamento: 'devolucao registrada hoje'). 13/10: com o motivo voltando a ser lido, as 190 notas de 09 a 12/10
      // virariam lance HOJE, punindo o dia errado na estreia da Liga.
      if (String(dv.data || '').slice(0, 10) !== t.dia) return;
      const base = `nota ${dv.nota} de ${dv.data || '?'} | ${brl(dv.valor)} | ${dv.cliente || 'cliente sem nome'} | motivo oficial: ${dv.motivos || 'sem motivo'}`;
      if (dv.naoPediu === true) out.push({ chave: `ver_dev|${v.id}|${dv.nota}`, nivel: 'vermelho', v, valor: dv.valor, cliente: dv.cliente, cid: dv.cid, prova: base });
      else if (dv.naoPediu === false && DEV_MOTIVO_COMERCIAL.test(dv.motivos || '')) out.push({ chave: `golcontra_dev|${v.id}|${dv.nota}`, nivel: 'golcontra', v, valor: dv.valor, cliente: dv.cliente, cid: dv.cid, prova: base });
    });

    v.cl.forEach((c) => {
      const diasC = diasDesde(c.ultima_compra, t.dia);
      // AS: so conta acima de 90 dias (Vitorio, 13/10/2026: "o AS ja atende 99% dos clientes no mes"); varejo continua acima de 30 dias
      const ehInativo = diasC != null && diasC > (['AS', 'PET AS'].includes(String(v.canal || '').toUpperCase()) ? 90 : 30);
      const ehRecorrencia = !!c.recorrencia;
      const tagsConhecidas = c.recorrencia !== null; // false = informou e nao tem; null = nao informou (nao cria gol de resgate)
      // RECORRENCIA = DEFESA (+3), nunca gol (decisao do Vitorio, 05/10/2026): antes o mesmo cliente com a tag gerava gol de
      // resgate (+6) E defesa (+3). O gol de resgate fica so para cliente parado ha mais de 30 dias SEM a tag.
      if (['POSITIVADO', 'EFETIVADO'].includes(c.status) && ehInativo && !ehRecorrencia && tagsConhecidas) {
        out.push({ chave: `gol_inativo|${v.id}|${c.id}`, nivel: 'gol', v, c, prova: [provaPedidoHoje(c), (qualificaGol(v.carteira, c) || {}).texto].filter(Boolean).join(' | ') });
      }
      if (['POSITIVADO', 'EFETIVADO'].includes(c.status) && c.checkin_horario) {
        out.push({ chave: `pedido_rota|${v.id}|${c.id}`, nivel: 'pedido_rota', v, c, prova: [provaPedidoHoje(c), (qualificaGol(v.carteira, c) || {}).texto].filter(Boolean).join(' | ') });
      }
      // GOL DE MARCA PROPRIA (a partir de 08/10/2026): pedido do cliente com R$ 50+ de Marca Propria Triunfante
      { const mp = (c.industrias || []).filter((x) => { const nI = String(x.n || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /MARCA PROPRIA/.test(nI) && !/NAO E MARCA PROPRIA/.test(nI); /* 10/11/2026 (Vitorio: 'palete nao conta'): TRIUNFANTE (NAO E MARCA PROPRIA) = PALLET 8171 */ }).reduce((a, x) => a + (Number(x.v) || 0), 0);
        if (t.dia >= '2026-10-08' && mp >= 50 && ['POSITIVADO', 'EFETIVADO'].includes(c.status)) out.push({ chave: `gol_marca_propria|${v.id}|${c.id}`, nivel: 'gol', v, c, prova: [`MARCA PROPRIA R$ ${mp.toFixed(2).replace('.', ',')} (minimo R$ 50)`, provaPedidoHoje(c), (qualificaGol(v.carteira, c) || {}).texto].filter(Boolean).join(' | ') }); }
      if (c.dobrouMix) out.push({ chave: `gol_mix|${v.id}|${c.id}`, nivel: 'gol', v, c, prova: [provaPedidoHoje(c), (qualificaGol(v.carteira, c) || {}).texto].filter(Boolean).join(' | ') });
      if (c.dobradinhaQuinzenas) out.push({ chave: `gol_quinzenas|${v.id}|${c.id}`, nivel: 'gol', v, c, prova: [provaPedidoHoje(c), provaQuinzenas(c), (qualificaGol(v.carteira, c) || {}).texto].filter(Boolean).join(' | ') });
      if (c.bonificacao) out.push({ chave: `ver_bonif|${v.id}|${c.id}`, nivel: 'vermelho', v, c });
      if (c.recorrencia && ['POSITIVADO', 'EFETIVADO'].includes(c.status)) out.push({ chave: `def|${v.id}|${c.id}`, nivel: 'defesa', v, c });
      if (v.campo) {
        const distM = distanciaM(c.lat, c.lon, c.checkout_lat, c.checkout_lon);
        if (false && impedimentoGpsConfiavel(v, c, distM))   /* 28/11/2026: GPS abandonado (Vitorio) */ out.push({ chave: `imp|gps|${v.id}|${c.id}`, nivel: 'impedimento', v, c, prova: provaVisita(c, `check-out a ${Math.round(distM)} m do cadastro do cliente; cadastro ${c.lat},${c.lon}; check-out ${c.checkout_lat},${c.checkout_lon}`) });
      }
      if (['POSITIVADO', 'EFETIVADO'].includes(c.status) || !c.motivo) return;
      const m = c.motivo.toUpperCase();
      const dias = diasDesde(c.ultima_compra, t.dia);
      if (!v.campo) return;
      if (m.includes('ESTOQUE SUFICIENTE') && (dias == null || dias > DIAS_PENALTI_ESTOQUE)) {
        out.push({ chave: `pen|estoque|${v.id}|${c.id}`, nivel: 'penalti', v, c, dias });
      } else if ((m.includes('FECHADO') || m.includes('ENCERROU')) && (dias == null || dias > DIAS_PENALTI_FECHADO)) {
        out.push({ chave: `pen|fechado|${v.id}|${c.id}`, nivel: 'penalti', v, c, dias });
      } else if (c.tempo_visita === '00:00') {
        out.push({ chave: `imp|visita0|${v.id}|${c.id}`, nivel: 'impedimento', v, c, prova: provaVisita(c, 'visita de 00:00 (sem permanencia)') });
      }
    });

    // TRIPLA DE MARCA PROPRIA (a partir de 09/10/2026, Varejo e AS): 3+ clientes diferentes no dia com R$ 50+ de Marca Propria cada. Um lance por vendedor por dia (+10).
    if (t.dia >= '2026-10-09') {
      const mpDe = (c) => (c.industrias || []).filter((x) => { const nI = String(x.n || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /MARCA PROPRIA/.test(nI) && !/NAO E MARCA PROPRIA/.test(nI); /* 10/11/2026 (Vitorio: 'palete nao conta'): TRIUNFANTE (NAO E MARCA PROPRIA) = PALLET 8171 */ }).reduce((a, x) => a + (Number(x.v) || 0), 0);
      const mpCli = (v.cl || []).filter((c) => ['POSITIVADO', 'EFETIVADO'].includes(c.status) && mpDe(c) >= 50);
      if (mpCli.length >= 3) out.push({ chave: `gol_mp_tripla|${v.id}`, nivel: 'gol', v, prova: `${mpCli.length} clientes com R$ 50+ de MARCA PROPRIA no dia (minimo 3): ` + mpCli.map((c) => `${c.nome} R$ ${mpDe(c).toFixed(2).replace('.', ',')}`).join('; ') });
    }
    // Amarelo as 10h (11h no fuso): rota ativa sem NENHUM check-in/visita (regra de 19/10/2026; antes tambem cobrava pedido).
    // Vermelho de abandono as 11h (12h no fuso): rota ativa ainda sem nenhuma visita feita. Regra de 06/10/2026 (antes o vermelho era as 10h).
    const limAmarelo = v.fuso1h ? 11 : 10, limVermelho = v.fuso1h ? 12 : 11;
    const hh = String(t.h).padStart(2, '0');
    if (v.campo && v.temRota && t.h >= limAmarelo && t.h < 19 && v.feitas === 0 /* AMARELO SO POR FALTA DE CHECK-IN desde 19/10/2026 (Vitorio): pedido de manha nao e mais cobrado */) {
      out.push({ chave: `ven10|${v.id}`, nivel: 'amarelo', v, prova: v.feitas === 0 ? `nenhuma visita nem check-in de varejo (${v.cl.length} clientes na rota) as ${hh}h (limite ${limAmarelo}h)` : `${v.feitas} visitas feitas, 0 pedidos e digitado R$ 0 as ${hh}h (limite ${limAmarelo}h)` });
    }
    if (v.campo && v.temRota && t.h >= limVermelho && t.h < 19 && v.feitas === 0) {
      out.push({ chave: `vis11|${v.id}`, nivel: 'vermelho', v, prova: `${v.cl.length} clientes na rota, 0 visitas feitas as ${hh}h (limite ${limVermelho}h)` });
    }
  });
  return out;
}

// X-APP-SECRET (13/10/2026): desde 09/10 o CEVEN exige o header em /api/rca/*. Este getJson nao mandava: TODA consulta de motivo de devolucao voltava 401
// e nenhuma nota foi resolvida desde 08/10 23:24 (196 notas de outubro sem motivo => nenhum Gol Contra nem Cartao Vermelho por devolucao desde 09/10).
let cevenBloqueado = false;   // 429 nesta rodada: para de consultar (cada tentativa renova o bloqueio do CEVEN)
async function getJson(url) {
  try {
    if (cevenBloqueado) return null;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json', 'X-App-Secret': CEVEN_APP_SECRET }, signal: AbortSignal.timeout(20000) });
    if (r.status === 429) { cevenBloqueado = true; return null; }
    if (!r.ok) return null;
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
}

// DEVOLUCOES (Vitorio, 05/10/2026: "devolucao nao fez pedido e PENALTI gravissimo, o endpoint esta na cara do gol"):
// fonte = lista oficial do CEVEN (/api/rca/devolucoes, ja guardada pela varredura) + motivo oficial por nota
// (/api/rca/devolucoes/{nota}). motivo CLIENTE NAO PEDIU = Cartao Vermelho (-10); qualquer outro motivo = Gol Contra (-4).
// Nota sem motivo confirmado NAO gera lance (nunca assume). Janela: notas do mes corrente; uma nota gera UM lance (tv-lances nao repete).
const CEVEN_API = 'https://ceven.drivetriunfante-locomotiva.com.br';
const DEV_MAX_MOTIVOS_POR_RODADA = 6;   // 13/10: o CEVEN limita /api/rca/* a ~3 chamadas por minuto (por IP, dividido com a varredura); as notas MAIS NOVAS primeiro // a janela e o MES CORRENTE (Vitorio, 05/10/2026: "desde 01/10"); o que nao couber numa rodada entra na proxima
// Gol Contra so para motivo COMERCIAL (Vitorio, 05/10/2026: "so registre os motivos comerciais"). Estoque/logistica/ambiguo nao pune.
const DEV_MOTIVO_COMERCIAL = /SEM DINHEIRO|COND.{1,3}PAGTO|EMITIU COD|PEDIDO DUPLICADO|RECUSOU MERC|PRECO DIFERENTE/;
// RECHECAGEM DO STATUS DOS PEDIDOS (Vitorio, 26/10/2026: "faturado e o status final... bloqueados ou liberados a gente precisa rechecar... com os timelines"):
// a cada rodada, relê no CEVEN o historico de poucos clientes com pedido ainda NAO final (ultimos 10 dias), bloqueados primeiro e quem esta ha mais tempo sem
// conferir. Cada leitura atualiza todos os pedidos recentes daquele cliente (pedido_status) e grava a mudanca na linha do tempo (pedido_status_hist).
const RECHECA_POR_RODADA = 4;   // cota de /api/rca/* (4 por rodada, sem roubar tempo dos lances)
async function rechecaPedidos(env) {
  try {
    await garanteTabelasPedido(env);
    const lim = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10);
    // semente: pedidos do dia ja analisados pelo coletor (cache_analise_cliente) entram na tabela com o status lido (INSERT OR IGNORE: so os novos gravam)
    const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const { results: ca } = await env.DB.prepare("SELECT chave, json, criado_em FROM cache_analise_cliente WHERE criado_em >= ? AND chave LIKE ?").bind(Date.now() - 35 * 60 * 1000, '%|%|%|' + dia + '|%').all();
    const sem = [];
    for (const r of ca || []) {
      const [k, rca, cli] = String(r.chave).split('|');
      let x = null; try { x = JSON.parse(r.json); } catch { continue; }
      const p = x && x.pedidoHoje;
      if (!p || !p.num || !p.status_pedido) continue;
      const numPed = String(p.num);
      const st = String(p.status_pedido).toUpperCase().trim(), em = new Date(r.criado_em).toISOString();
      const donoRca = rcaDoPedido(numPed) || rca;
      sem.push(env.DB.prepare("INSERT OR IGNORE INTO pedido_status (num, filial, rca, id_cliente, data_pedido, status, valor, valor_winthor, categoria_corte, itens_cortados, final, primeiro_em, atualizado_em, rechecado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(numPed, k.replace(/1$/, '').toUpperCase(), donoRca, cli, p.data || dia, st, Number(p.total_clube || p.valor) || null, Number(p.vl_faturado_winthor) || null, p.categoria_corte || null, (p.itens_cortados || []).length, /FATURAD|CANCELAD/.test(st) ? 1 : 0, em, em, em));
      sem.push(env.DB.prepare('INSERT OR IGNORE INTO pedido_status_hist (num, status, visto_em) VALUES (?, ?, ?)').bind(numPed, st, em));
    }
    for (let i = 0; i < sem.length; i += 100) await env.DB.batch(sem.slice(i, i + 100));
    const { results } = await env.DB.prepare(`SELECT filial, rca, id_cliente, MIN(CASE WHEN status LIKE 'BLOQ%' THEN 0 ELSE 1 END) pri, MIN(COALESCE(rechecado_em, '')) ult
      FROM pedido_status WHERE final = 0 AND data_pedido >= ? GROUP BY filial, rca, id_cliente ORDER BY pri, ult LIMIT ?`).bind(lim, RECHECA_POR_RODADA).all();
    let feitos = 0;
    const agora = new Date().toISOString();
    for (const p of results || []) {
      if (cevenBloqueado) break;
      let h = null;
      try {
        h = await getJson(`${CEVEN_API}/api/rca/historico-cliente/${encodeURIComponent(p.id_cliente)}?filial=${String(p.filial).toLowerCase()}1&id=${p.rca}`);
      } catch (e) { h = null; }
      if (!h || !Array.isArray(h.ultimas_visitas)) {
        // Falha ou cliente sem visitas: avança rechecado_em para NÃO travar a fila no mesmo cliente eternamente (29/10/2026)
        try {
          await env.DB.prepare("UPDATE pedido_status SET rechecado_em = ? WHERE filial = ? AND id_cliente = ? AND final = 0").bind(agora, p.filial, p.id_cliente).run();
        } catch (e) {}
        continue;
      }
      await gravaStatusPedidos(env, p.filial, p.rca, p.id_cliente, h.ultimas_visitas);
      feitos++;

      // DESTRAVA DA FILA (29/10/2026): pedidos do cliente que SUMIRAM do historico do CEVEN (excluidos/cancelados no Winthor)
      // Se o cliente tem visitas retornadas mas um pedido aberto antigo nao veio nelas, ele foi cancelado ou precisa avancar o rechecado_em
      try {
        const numsVistos = (h.ultimas_visitas || []).map((v) => String(v.num_pedido)).filter(Boolean);
        if (numsVistos.length) {
          const inPlaceholders = numsVistos.map(() => '?').join(',');
          await env.DB.prepare(`UPDATE pedido_status SET rechecado_em = ?,
            status = CASE WHEN data_pedido >= date('now', '-7 days') THEN 'CANCELADO' ELSE status END,
            final = CASE WHEN data_pedido >= date('now', '-7 days') THEN 1 ELSE final END
            WHERE filial = ? AND id_cliente = ? AND final = 0 AND num NOT IN (${inPlaceholders})`)
            .bind(agora, p.filial, p.id_cliente, ...numsVistos).run();
        } else {
          await env.DB.prepare("UPDATE pedido_status SET rechecado_em = ? WHERE filial = ? AND id_cliente = ? AND final = 0").bind(agora, p.filial, p.id_cliente).run();
        }
      } catch (e) {}
    }
    return feitos;
  } catch (e) { return 0; }
}
async function carregaDevolucoes(env, t, filialDoRca) {
  // 08/12/2026: fonte = CEVEN Partner (ceven_api_devolucoes + itens), decisao de 28/11 ("devolucao pela Partner").
  //   A varredura antiga (varredura_central_rca.devolucoes_json) parou: em 08/12 tinha 0 linhas e a Liga ficava sem devolucao.
  //   Mesmas regras de antes: so o mes corrente, nota de R$ 0 nao conta (bonificacao voltando), so a filial do vendedor hoje.
  const out = new Map();
  try {
    const ini = t.dia.slice(0, 8) + '01';
    const { results } = await env.DB.prepare(
      `SELECT d.filial, d.numero_nota nota, d.dia, d.vendedor_id rca, d.codigo_cliente cid, d.valor_total valor, d.motivo_principal mp, d.nao_pediu np,
              (SELECT GROUP_CONCAT(DISTINCT UPPER(TRIM(i.motivo))) FROM ceven_api_devolucoes_itens i WHERE i.filial = d.filial AND i.numero_nota = d.numero_nota AND COALESCE(i.motivo, '') <> '') mi
         FROM ceven_api_devolucoes d WHERE d.dia >= ? AND d.dia <= ? AND d.valor_total > 0 AND d.vendedor_id IS NOT NULL`).bind(ini, t.dia).all();
    for (const r of results || []) {
      const rca = String(Number(r.rca)); if (!rca || rca === 'NaN') continue;
      const fr = filialDoRca.get(rca); if (!fr) continue;
      if (String(fr).toUpperCase().slice(0, 3) !== String(r.filial || '').toUpperCase().slice(0, 3)) continue;
      const motivos = [...new Set([String(r.mp || '').trim().toUpperCase(), ...String(r.mi || '').split(',').map((x) => x.trim())].filter(Boolean))];
      if (!motivos.length) continue;   // sem motivo: nao assume nada
      const naoPediu = Number(r.np) === 1 || motivos.some((m) => m.includes('NAO PEDIU') || m.includes('NÃO PEDIU'));
      (out.get(rca) || out.set(rca, []).get(rca)).push({ nota: String(r.nota), valor: Number(r.valor) || 0, cliente: null, cid: r.cid ? String(r.cid) : null, data: String(r.dia).slice(0, 10), naoPediu, motivos: motivos.join(' / ').slice(0, 200) });
    }
  } catch (e) { /* sem devolucao nesta rodada: nunca inventa */ }
  return out;
}

// Fallback quando a varredura central do CEVEN falha (HTTP 500): usa SOMENTE pedidos aceitos no WinThor (pedido_status)
// e check-ins reais de GPS (cv_checkin / cv_venda_dia). Nunca usa pedido digitado do Clube para gerar gol.
async function carregarFallbackWinthorClube(env, dia) {
  const pedPorRca = new Map();
  const chkPorRca = new Map();
  const clubeDiaPorRca = new Map();
  const [pedRes, chkRes, cluRes] = await Promise.all([
    env.DB.prepare(
      "SELECT filial, rca, id_cliente, num, COALESCE(NULLIF(valor_winthor, 0), valor) v, status FROM pedido_status WHERE data_pedido = ? AND UPPER(COALESCE(status, '')) NOT IN ('CANCELADO', 'BLOQUEADO') AND COALESCE(valor_winthor, valor, 0) > 0"
    ).bind(dia).all().catch(() => ({ results: [] })),
    env.DB.prepare(
      "SELECT filial, rca, nome, tipo, data_hora, cliente, fantasia FROM cv_checkin WHERE dia = ? ORDER BY data_hora ASC"
    ).bind(dia).all().catch(() => ({ results: [] })),
    env.DB.prepare(
      "SELECT filial, rca, nome, roteiros, visitas_rota FROM cv_venda_dia WHERE dia = ?"
    ).bind(dia).all().catch(() => ({ results: [] })),
  ]);
  for (const p of pedRes.results || []) {
    const k = `${String(p.filial || '').toUpperCase()}|${String(p.rca)}`;
    if (!pedPorRca.has(k)) pedPorRca.set(k, []);
    pedPorRca.get(k).push(p);
  }
  for (const c of chkRes.results || []) {
    const k = `${String(c.filial || '').toUpperCase()}|${String(c.rca)}`;
    if (!chkPorRca.has(k)) chkPorRca.set(k, []);
    chkPorRca.get(k).push(c);
  }
  for (const r of cluRes.results || []) {
    const k = `${String(r.filial || '').toUpperCase()}|${String(r.rca)}`;
    clubeDiaPorRca.set(k, r);
  }
  return { pedPorRca, chkPorRca, clubeDiaPorRca };
}

function aplicarFallbackWinthorClube(filial, codigo, d, fb) {
  if (d && !d.erro && Array.isArray(d.clientes) && d.clientes.length > 0 && !(d.falhas && d.falhas.length === 3)) {
    return d;
  }
  const k = `${String(filial).toUpperCase()}|${String(codigo)}`;
  const peds = fb.pedPorRca.get(k) || [];
  const chks = fb.chkPorRca.get(k) || [];
  const clu = fb.clubeDiaPorRca.get(k) || null;
  if (!peds.length && !chks.length) return d;

  const porCli = new Map();
  for (const c of chks) {
    const cid = String(c.cliente || '').trim();
    if (!cid) continue;
    if (!porCli.has(cid)) {
      porCli.set(cid, {
        id: cid,
        nome: c.fantasia || `Cliente #${cid}`,
        status: 'VISITA',
        checkin_horario: null,
        checkout_horario: null,
        tempo_visita: null,
        recorrencia: null,
        ultima_compra: null,
      });
    }
    const item = porCli.get(cid);
    const hms = String(c.data_hora || '').slice(11, 19);
    if (c.tipo === 'CHECKIN' && hms && !item.checkin_horario) item.checkin_horario = hms;
    if (c.tipo === 'CHECKOUT' && hms) item.checkout_horario = hms;
  }

  let digHoje = 0;
  for (const p of peds) {
    const val = Number(p.v) || 0;
    digHoje += val;
    const cid = String(p.id_cliente || '').trim() || `PED_${p.num}`;
    if (!porCli.has(cid)) {
      porCli.set(cid, {
        id: cid,
        nome: `Cliente #${cid}`,
        status: 'POSITIVADO',
        checkin_horario: null,
        checkout_horario: null,
        tempo_visita: null,
        recorrencia: null,
        ultima_compra: null,
      });
    }
    const item = porCli.get(cid);
    item.status = 'POSITIVADO';
    item.pedido_hoje = { num: p.num, valor: val, status_pedido: p.status };
  }

  const clientes = [...porCli.values()];
  const nome = (d && d.nome) || (clu && clu.nome) || (chks[0] && chks[0].nome) || `RCA ${codigo}`;
  return {
    ...(d && !d.erro ? d : {}),
    nome,
    clientes,
    dig_hoje: Math.round(digHoje * 100) / 100,
    pos_hoje: peds.length ? new Set(peds.map((p) => String(p.id_cliente))).size : 0,
    _fonte_lances: 'winthor_clube_checkin',
  };
}

export async function onRequestGet({ env, request }) {
  const cors = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (!env.DB) return new Response(JSON.stringify({ erro: 'D1 (env.DB) não configurado' }), { status: 503, headers: cors });
  // CHAMPIONS ENCERRADA (Vitorio, 18/12/2026 18h): nao gera mais lance nenhum
  if (await (await import('../_lib/champions_encerrada.js')).championsEncerrada(env.DB)) return new Response(JSON.stringify({ pulado: 'Champions encerrada' }), { headers: cors });

  const t0 = Date.now();
  const t = agoraSP();
  const urlParams = new URL(request.url).searchParams;
  if (urlParams.get('so_recheca') === '1') {
    const feitos = await rechecaPedidos(env, urlParams.get('rca'), urlParams.get('filial'));
    return new Response(JSON.stringify({ recheca: 'ok', feitos }), { headers: cors });
  }
  // TRAVA DA MADRUGADA (06/10/2026): a meia-noite o CEVEN ainda serve o roteiro de ONTEM com o dia novo; o coletor registrava os lances de ontem como se
  // fossem de hoje (845 lances em 06/10, 793 repetidos de 05/10; 1.813 em 01/10). Antes das 06h nao ha venda do dia: nao coleta nada.
  if (t.h < 6 && !new URL(request.url).searchParams.has('madrugada')) {
    return new Response(JSON.stringify({ status: 'MADRUGADA_SEM_COLETA', dia: t.dia, hora: t.hms }), { headers: cors });
  }
  // FERIADO NAO CONTA PARA A LIGA (Vitorio, 13/10/2026: "ja falamos"): em 12/10 o coletor deu 6 amarelos e 6 vermelhos (-78) em pleno feriado. Sem lance nenhum.
  if (ehFeriado(t.dia)) {
    return new Response(JSON.stringify({ status: 'FERIADO_SEM_LANCE', dia: t.dia, hora: t.hms }), { headers: cors });
  }
  // FIM DE SEMANA SEM LANCE (Vitorio, 19/10/2026: "final de semana nao quero nenhum lance"): em 17/10 sairam 18 lances (-82) num sabado.
  if (ehFimDeSemana(t.dia)) {
    return new Response(JSON.stringify({ status: 'FIM_DE_SEMANA_SEM_LANCE', dia: t.dia, hora: t.hms }), { headers: cors });
  }
  const forcar = new URL(request.url).searchParams.has('forcar');
  if (!forcar && !rodaAgora(5, undefined, await freioCusto(env))) return new Response(JSON.stringify({ status: 'FORA_DO_HORARIO', dia: t.dia, hora: t.hms }), { headers: cors });

  // GANCHOS INTERNOS (so D1, idempotentes): rodam ANTES das travas de lock/cache. Antes ficavam no fim do coletor e nao rodavam quando a coleta
  // pulava (cache fresco porque as TVs gravam o tempo todo, ou WhatsApp ativo): a Bola Cheia das 18h de 07/10/2026 nao congelou por isso.
  let auditoria = 'pulado', fechamento = 'pulado', bolaCheia = 'pulado';
  {
    const chama = async (rota, ms) => { try { const r = await fetch(`${new URL(request.url).origin}${rota}`, { signal: AbortSignal.timeout(ms) }); return await r.json().catch(() => ({})); } catch (e) { return { status: 'falhou' }; } };
    const [ja, jf, jb] = await Promise.all([
      t.h >= 8 ? chama('/api/cron-auditoria-lances?rodar=1&se_velho=1', 60000) : null, // AUDITORIA LANCE POR LANCE (a cada ~25 min)
      (t.agoraMin >= 22 * 60 || (t.h >= 6 && t.h < 9)) ? chama('/api/cron-fechamento-dia', 50000) : null, // o dia fecha as 22h; de manha pega o dia anterior ainda aberto
      (t.agoraMin >= 18 * 60 && t.agoraMin < 22 * 60) ? chama('/api/bola-cheia?rodar=1', 50000) : null // BOLA CHEIA: congela o vencedor de cada filial as 18h
    ]);
    if (ja) auditoria = ja.auditados != null ? String(ja.auditados) : (ja.status || 'ok');
    if (jf) fechamento = jf.status || 'ok';
    if (jb) bolaCheia = jb.status || 'ok';
  }

  if (!forcar) {
    const lock = await env.DB.prepare("SELECT dono, criado_em FROM cron_lock_global WHERE id = 1").first().catch(() => null);
    if (lock) {
      const idadeLockMs = Date.now() - new Date(lock.criado_em + 'Z').getTime();
      if (idadeLockMs < 5 * 60 * 1000) {
        return new Response(JSON.stringify({ status: 'PULADO_WHATSAPP_ATIVO', dono: lock.dono }), { headers: cors });
      }
    }
    // PULA SO SE O PROPRIO COLETOR RODOU HA MENOS DE 3 MIN (08/10/2026): antes olhava o ultimo lance gravado por QUALQUER tela; com as TVs abertas isso acontecia o tempo todo e o coletor
    // quase nunca rodava (hat-tricks do time do Gessandro em 07/10 nao foram gravados; ~11% dos lances ficaram sem prova). O gatilho e de 5 em 5 min, entao isto so evita rodadas duplicadas.
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS coletor_estado (id INTEGER PRIMARY KEY CHECK (id = 1), ultima_exec TEXT)').run();
    const ult = await env.DB.prepare('SELECT ultima_exec FROM coletor_estado WHERE id = 1').first();
    if (ult && ult.ultima_exec) {
      const idadeMs = Date.now() - new Date(ult.ultima_exec).getTime();
      if (idadeMs < 3 * 60 * 1000) {
        return new Response(JSON.stringify({ status: 'CACHE_FRESCO', idade_s: Math.round(idadeMs / 1000) }), { headers: cors });
      }
    }
    await env.DB.prepare("INSERT INTO coletor_estado (id, ultima_exec) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET ultima_exec = excluded.ultima_exec").bind(new Date().toISOString()).run();
  }

  const url = new URL(request.url);
  const origin = url.origin;
  const { results: canalRows } = await env.DB.prepare(
    "SELECT r.codigo, UPPER(COALESCE(f.codigo, r.filial_id)) as filial FROM representantes r LEFT JOIN filiais f ON r.filial_id = f.id WHERE r.ativo = 1"
  ).all();
  if (!canalRows || !canalRows.length) {
    return new Response(JSON.stringify({ erro: 'nenhum representante ativo no D1' }), { status: 502, headers: cors });
  }

  // canal/supervisor por RCA: mesma fonte que a TV usa (Gestao de Equipe via /api/tv-mostra)
  const canalMapa = new Map();
  const semLances = new Set();   // representante (ou flag lances=false na Gestao): nao e monitorado nem cobrado (Vitorio, 12/10/2026)
  try {
    const m = await getJson(`${origin}/api/tv-mostra`);
    const filiais = m?.filiais || {};
    for (const lista of Object.values(filiais)) {
      if (!Array.isArray(lista)) continue;
      for (const v2 of lista) if (v2 && v2.rca != null) { if (v2.participa && v2.participa.lances === false) semLances.add(String(v2.rca)); canalMapa.set(String(v2.rca), { canal: String(v2.canal || '').toUpperCase(), sup: v2.supervisor || '', carteira: String(v2.carteira || '').toUpperCase() }); }
    }
  } catch {}

  const rcasPorFilial = {};
  // LISTA = banco (representantes) + PLANILHA (tv-mostra): vendedor novo entra na planilha antes de entrar no banco (05/10/2026: RCAs 1121-1128 e 1097 ficavam fora da varredura,
  // da Executiva e do painel do mes; ex.: Jeferson/TPA R$ 93,7 mil faturados nao apareciam). Nunca inventa: so soma quem a planilha lista.
  try {
    const jaTem = new Set(canalRows.map((r) => String(r.codigo)));
    const mp = await (await fetch(new URL('/api/tv-mostra', request.url), { signal: AbortSignal.timeout(8000) })).json();
    for (const [sg, lista] of Object.entries((mp && mp.filiais) || {})) for (const x of Array.isArray(lista) ? lista : []) {
      if (x && x.rca != null && !jaTem.has(String(x.rca))) { canalRows.push({ codigo: String(x.rca), filial: String(sg).toUpperCase() }); jaTem.add(String(x.rca)); }
    }
  } catch { /* sem planilha: segue so com o banco */ }
  for (const r of canalRows) (rcasPorFilial[r.filial] = rcasPorFilial[r.filial] || []).push(r.codigo);
  const [devPorRca, fbWinthorClube] = await Promise.all([
    carregaDevolucoes(env, t, new Map(canalRows.map((r) => [String(r.codigo), r.filial]))),
    carregarFallbackWinthorClube(env, t.dia),
  ]);

  const FUSO1H = ['TCG', 'MCD', 'TCA'];
  let totalNovos = 0, totalFalhas = 0;
  const porFilial = {};

  for (const [filial, codigos] of Object.entries(rcasPorFilial)) {
    const vs = [];
    for (let i = 0; i < codigos.length; i += LOTE) {
      const lote = codigos.slice(i, i + LOTE).filter((c) => !semLances.has(String(c)));   // representante: nem busca (economiza chamada ao CEVEN)
      const resultados = await Promise.all(
        lote.map(async (codigo) => {
          const d = await getJson(`${origin}/api/tv-vendedor?filial=${filial}&id=${codigo}&central=1&so_base=1&hist=1${['AS', 'PET AS'].includes((canalMapa.get(String(codigo)) || {}).canal) ? '&canal=AS' : ''}`);
          return { codigo, d };
        })
      );
      for (const { codigo, d: dRaw } of resultados) {
        const d = aplicarFallbackWinthorClube(filial, codigo, dRaw, fbWinthorClube);
        if (!d || d.erro || (d.falhas && d.falhas.length === 3 && !d._fonte_lances)) { totalFalhas++; continue; }
        const info = canalMapa.get(String(codigo)) || {};
        const v = vend(codigo, info.canal, info.sup, d, info.carteira);
        v.fuso1h = FUSO1H.includes(filial);
        v.devolucoesHoje = devPorRca.get(String(codigo)) || [];
        vs.push(v);
      }
    }
    if (!vs.length) continue;
    try { await enriqueceIndustrias(env, filial, vs, t.dia); } catch (e) {}
    const lances = calcAlertas(vs, t);
    if (!lances.length) { porFilial[filial] = 0; continue; }

    const body = {
      filial,
      lances: lances.slice(0, 200).map((l) => ({
        chave: l.chave, nivel: l.nivel, rca: l.v?.id, vendedor: l.v?.nome, supervisor: l.v?.sup,
        cliente_id: l.c?.id || l.cid, cliente: l.c?.nome || l.cliente, motivo: l.c?.motivo, dias_sem_compra: l.dias, ultima_compra: l.c?.ultima_compra, tempo_visita: l.c?.tempo_visita, obs: l.prova || null
      }))
    };
    const resReal = await fetch(`${origin}/api/tv-lances`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => null);
    const j = resReal && resReal.ok ? await resReal.json().catch(() => null) : null;
    const novos = j?.novos?.length || 0;
    totalNovos += novos;
    porFilial[filial] = novos;
  }

  // RECHECAGEM DOS PEDIDOS (apos os lances das 11 filiais): so se sobrou tempo no tick
  if (Date.now() - t0 < 80000) {
    try { await rechecaPedidos(env); } catch {}
  }

  // Semana Invicta: confere a semana fechada (sexta apos as 19h) e grava o lance. Idempotente; so custa uma leitura rapida quando nao ha nada a fazer.
  let invicta = 'pulado';
  try { const ri = await fetch(`${origin}/api/cron-semana-invicta`, { signal: AbortSignal.timeout(40000) }); const ji = await ri.json().catch(() => ({})); invicta = ji.status || String(ri.status); } catch { invicta = 'falhou'; }

  // Arvore viva do CEVEN (supervisor de cada vendedor muda todo dia): renova se passou de 45 min
  let arvore = 'pulado';
  try { if (t.h >= 5) { const a = await garanteArvore(env, 45); arvore = a.status + (a.filiais_falharam && a.filiais_falharam.length ? ' (falharam: ' + a.filiais_falharam.join(',') + ')' : ''); } } catch { arvore = 'falhou'; }

  // NOTIFICACOES DE LANCES PARA OS SUPERVISORES (Vitório, 06/10/2026): a cada hora cheia (09h a 20h) uma notificacao por supervisor no sino do CEVEN. Desligado por padrao (config_flags).
  let notifSup = 'pulado';
  if (t.h >= 9 && t.h <= 20) { // o endpoint decide: 1 envio por hora cheia (nao depende do minuto exato do coletor)
    try { const rn = await fetch(`${origin}/api/cron-notificacoes-supervisores?rodar=1`, { signal: AbortSignal.timeout(60000) }); const jn = await rn.json().catch(() => ({})); notifSup = jn.status ? jn.status + (jn.notificacoes != null ? ` (${jn.ok}/${jn.notificacoes})` : '') : String(rn.status); } catch { notifSup = 'falhou'; }
  }

  // FECHAMENTO E CONFERENCIA DO DIA (Vitório, 06/10/2026: "tem que estar tudo cravado"): depois das 19h30 congela o dia da liga e confere o D1 contra o CEVEN (fatias de 60 vendedores)
  let conferencia = 'pulado';
  if (t.agoraMin >= 22 * 60 + 5) { // a conferencia roda depois do fechamento, antes do CEVEN virar o dia
    try { const rc = await fetch(`${origin}/api/cron-conferencia-dia?rodar=1`, { signal: AbortSignal.timeout(60000) }); const jc = await rc.json().catch(() => ({})); conferencia = jc.conferidos != null ? `${jc.conferidos}/${jc.total} (${(jc.divergentes || []).length} divergencia(s))` : String(rc.status); } catch { conferencia = 'falhou'; }
  }

  return new Response(JSON.stringify({
    status: 'ATUALIZADO', dia: t.dia, hora: t.hms, semana_invicta: invicta, arvore, notifSup, auditoria, fechamento, conferencia, bolaCheia, filiais_processadas: Object.keys(porFilial).length,
    novos_lances: totalNovos, falhas_rca: totalFalhas, por_filial: porFilial, duracao_ms: Date.now() - t0
  }), { headers: cors });
}
