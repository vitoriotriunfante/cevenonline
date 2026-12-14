/**
 * ============================================================================
 * CEVEN NOC — MOTOR UNIFICADO DE INTELIGÊNCIA OPERACIONAL (v4.0)
 * ============================================================================
 * FICHA DO ARQUIVO
 * O QUE É: motor central de TODOS os ciclos de WhatsApp (04:00 a 18:30). Puxa
 *          dados AO VIVO da API do CEVEN (não usa o SQLite de analises/) —
 *          coleta vendas/zerados, gestão de campo (compromissos/RETs), alerta
 *          de risco e monta/dispara as mensagens via Evolution API.
 * RODA: a cada disparo agendado em .github/workflows/ceven-cron-whatsapp.yml
 *       (chamado como `node pipeline/ceven_unified_engine.js --hora=X --acao=Y --destino=Z`).
 * LÊ: API do CEVEN ao vivo + scripts/supervisores_11_filiais_completo.json
 *     (árvore de vendedores — REGERADA a cada execução por
 *     scripts/atualizar_arvore_viva_11_filiais.js, chamado antes deste script
 *     pelo próprio workflow) + VENDEDORES AUDITADOS.xlsx (fonte de verdade
 *     manual, baixada do Google Drive pelo workflow — ver aplicarMostraDisparos).
 * ESCREVE: mensagens no WhatsApp (grupos/contatos reais) + pipeline/dados_abertura_matinal.json
 *          (cache do ciclo 04:00, commitado de volta pro repo pelo próprio workflow,
 *          consumido pelo ciclo 07:45).
 * USADO POR: ninguém além do próprio workflow de disparo — é o entrypoint.
 * FRESCOR ESPERADO: tempo real, a cada execução — não depende de nenhum dado
 *                   pré-calculado de um dia anterior (exceto o cache 04:00→07:45).
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
// BASE UNICA (Vitorio, 07/10/2026: "um motor so alimentando varias fontes"): antes de perguntar ao CEVEN, le o que a varredura central ja gravou (ver pipeline/fonte_base.js)
const fonteBase = require('./fonte_base');
const R = require('../public/regras.js'); // regras unicas (public/regras.js): canais, data de Brasilia, envio Evolution

// Limite global: no maximo 6 chamadas em andamento ao mesmo tempo (CEVEN e WhatsApp), qualquer que seja o lote.
// Antes os lotes somavam ate 24+ chamadas simultaneas e sobrecarregavam o servidor do CEVEN.
const LIMITE_CHAMADAS = 6;
let chamadasAtivas = 0;
const filaChamadas = [];
// Desde 09/10/2026 o CEVEN exige o header X-App-Secret (sem ele: 401 e o ciclo e abortado). Vem do secret CEVEN_APP_SECRET do GitHub.
const CEVEN_APP_SECRET = process.env.CEVEN_APP_SECRET || '';
if (!CEVEN_APP_SECRET) console.log('⚠️ CEVEN_APP_SECRET ausente: o CEVEN vai recusar as chamadas (401).');
axios.interceptors.request.use((config) => new Promise((resolve) => {
  if (config.url && config.url.includes('ceven.drivetriunfante-locomotiva.com.br')) {
    config.headers = config.headers || {};
    config.headers['X-App-Secret'] = CEVEN_APP_SECRET;
  }
  const entrar = () => { chamadasAtivas++; resolve(config); };
  if (chamadasAtivas < LIMITE_CHAMADAS) entrar(); else filaChamadas.push(entrar);
}));
const liberarChamada = () => { chamadasAtivas--; const proxima = filaChamadas.shift(); if (proxima) proxima(); };
axios.interceptors.response.use(
  (res) => { liberarChamada(); return res; },
  (err) => { liberarChamada(); return Promise.reject(err); }
);
const XLSX = require('xlsx');

// Configurações de API
const CEVEN_BASE = 'https://ceven.drivetriunfante-locomotiva.com.br';
// O historico do CLIENTE traz pedidos de TODOS os vendedores que o atendem (ex.: pasta Mars de outro RCA). O numero do pedido e o codigo do RCA
// + 6 digitos (177000874 = RCA 177). Corte, bloqueio e 'comprou' so valem para o pedido do PROPRIO vendedor (Vitorio, 05/10/2026: corte de Twix da
// pasta Mars apareceu no boletim do vendedor 60 e o mesmo pedido era contado para cada vendedor que visitou o cliente).
function ehPedidoDoRca(numPedido, rca) {
  const n = String(numPedido || ''), c = String(rca || '');
  return !!c && n.length === c.length + 6 && n.startsWith(c) && /^[0-9]+$/.test(n.slice(c.length));
}
// Tolerante: no Data Lake (set/out) 1,5% dos pedidos tem 5 ou 7 digitos depois do codigo (108600094 = RCA 1086; 5500000561 = RCA 550).
function ehPedidoTolerante(numPedido, rca) {
  const n = String(numPedido || ''), c = String(rca || '');
  const resto = n.length - c.length;
  return !!c && n.startsWith(c) && resto >= 5 && resto <= 7 && /^[0-9]+$/.test(n.slice(c.length));
}
// Dono do pedido entre os codigos conhecidos: primeiro o formato padrao (6 digitos), depois o tolerante; vence o codigo mais longo (RCA 10 x RCA 100).
function donoDoPedido(numPedido, codigos) {
  const n = String(numPedido || '');
  if (!/^[0-9]+$/.test(n)) return '';
  for (const teste of [ehPedidoDoRca, ehPedidoTolerante]) {
    let melhor = '';
    for (const c of codigos) if (c.length > melhor.length && teste(n, c)) melhor = c;
    if (melhor) return melhor;
  }
  return n.length > 6 ? n.slice(0, -6) : '';
}
// Login do administrador do CEVEN: vem dos segredos do GitHub (CEVEN_ADMIN_USER / CEVEN_ADMIN_PASS), nunca do codigo.
const CEVEN_USER = process.env.CEVEN_ADMIN_USER;
const CEVEN_PASS = process.env.CEVEN_ADMIN_PASS;

// Servidor de WhatsApp (Evolution API): vem dos segredos do GitHub (EVO_URL / EVO_KEY / EVO_INSTANCE), nunca do codigo.
const EVO_URL = (process.env.EVO_URL || '').replace(/\/$/, '');
const EVO_KEY = process.env.EVO_KEY;
const EVO_INSTANCE = process.env.EVO_INSTANCE || 'ceven-noc';
const WHATSAPP_VITORIO = ['5541987525605'];

// Mapeamento Oficial das 11 Filiais
const FILIAIS_MAP = {
  abc1: { sigla: 'ABC', gerente: 'Marcos' },
  api1: { sigla: 'API', gerente: 'Marcelo' },
  mcd1: { sigla: 'MCD', gerente: 'Cleverson / Adriano' },
  tbe1: { sigla: 'TBE', gerente: 'Diego' },
  tbl1: { sigla: 'TBL', gerente: 'Fábio' },
  tca1: { sigla: 'TCA', gerente: 'Becher' },
  tcg1: { sigla: 'TCG', gerente: 'Danilo' },
  tcv1: { sigla: 'TCV', gerente: 'Leonardo' },
  tpa1: { sigla: 'TPA', gerente: 'Radke / Anderson' },
  tph1: { sigla: 'TPH', gerente: 'Vagner / Fábio' },
  tsj1: { sigla: 'TSJ', gerente: 'Saldanha' }
};

// Funções Utilitárias
function toBrt(iso) {
  if (!iso) return '-';
  const dt = new Date(iso);
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(dt);
}

function cleanName(name) {
  if (!name) return 'Não informado';
  return name.replace(/^CLT\s*-\s*/i, '').replace(/^CLT\s+/i, '').trim();
}

// Classificação de canal real (area_atuacao do CEVEN). Grupos de negócio definidos por Vitório em 22/09/2026:
// Varejo = VJ + FARMA + PET VJ + ESP · AS = AS + PET AS · Excluídos de ambos: SUP, GER, NULO (sem classificação).
// Lista de exclusões adicionais (contas específicas) a ser fornecida por Vitório — ainda não aplicada.
const CANAIS_VAREJO = R.CANAIS_VAREJO;
const CANAIS_AS = R.CANAIS_AS;
function isCanalVarejo(canal) { return CANAIS_VAREJO.includes(canal); }
function isCanalAS(canal) { return CANAIS_AS.includes(canal); }

// Classifica risco de PDV: null = sem risco (comprou há <=30 dias)
// 'amarelo' = 1ª quinzena, sem compra há +30 dias (ainda tem 2ª visita este mês)
// 'vermelho' = 2ª quinzena, sem compra há +30 dias (não tem mais visita este mês)
function classificarRisco(dataUltimaCompraISO, hojeDate) {
  let diffDias = Infinity;
  if (dataUltimaCompraISO) {
    const dataCompra = new Date(dataUltimaCompraISO);
    diffDias = Math.floor((hojeDate - dataCompra) / 86400000);
  }
  if (diffDias <= 30) return null;
  return hojeDate.getDate() <= 15 ? 'amarelo' : 'vermelho';
}

function fmtMoeda(val) {
  return (val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// RESPOSTAS JA OBTIDAS NESTA EXECUCAO (15/10/2026): a trava de completude repete a coleta ate fechar; o que ja veio certo NAO e perguntado de novo
// ao CEVEN (senao cada rodada gasta a mesma cota e leva as mesmas recusas). Cada rodada so busca o que faltou: sempre converge.
const RESPOSTAS_OK = new Map();
async function safeGet(url, maxRetries = 3, timeout = 10000) {
  if (RESPOSTAS_OK.has(url)) return RESPOSTAS_OK.get(url);
  // BASE UNICA (26/10/2026): produtividade, dashboard, devolucoes e roteiro-hoje vem SO da base do dia (varredura central); o motor nao chama o CEVEN.
  // Sem a linha na base = falha da coleta (ateCompletar tenta de novo; nada sai incompleto). Antes: base se fresca (<45 min), senao CEVEN ao vivo.
  if (/\/api\/rca\/(produtividade|dashboard|devolucoes|roteiro-hoje)\?/.test(url)) {
    const daBase = fonteBase.lerBaseReserva(url);
    if (daBase !== undefined) { RESPOSTAS_OK.set(url, daBase); return daBase; }
    throw new Error('sem dado na base unica: ' + url.replace(/^.*\/api\//, '/api/'));
  }
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await axios.get(url, { timeout });
      RESPOSTAS_OK.set(url, res.data);
      return res.data;
    } catch (err) {
      if (attempt === maxRetries) {
        // CEVEN recusou (429 etc.): usa o dado REAL da base do dia (lido pela varredura central), nunca zero (15/10/2026)
        const reserva = fonteBase.lerBaseReserva(url);
        if (reserva !== undefined) return reserva;
        throw err;
      }
      // 429: espera o que o CEVEN pede (Retry-After) antes de tentar de novo
      const ra = err && err.response && err.response.status === 429 ? Number(err.response.headers && err.response.headers['retry-after']) : 0;
      await new Promise(r => setTimeout(r, ra > 0 ? Math.min(ra, 20) * 1000 : 600 * attempt));
    }
  }
  return null;
}

// 1. Autenticação no CEVEN Admin
async function getAdminToken() {
  if (!CEVEN_USER || !CEVEN_PASS) throw new Error('segredos CEVEN_ADMIN_USER / CEVEN_ADMIN_PASS nao configurados');
  // 13/10/2026 07:45: o login deu timeout de 10 s numa hora de pico do CEVEN e o ciclo inteiro foi ABORTADO sem tentar de novo. Agora: 5 tentativas,
  // 30 s cada, com pausa crescente (e respeita Retry-After no 429).
  let ultimoErro = null;
  for (let t = 1; t <= 5; t++) {
    try {
      const res = await axios.post(`${CEVEN_BASE}/api/admin/login`, { username: CEVEN_USER, password: CEVEN_PASS }, { timeout: 30000 });
      if (res.data && res.data.access_token) return res.data.access_token;
      ultimoErro = new Error('login sem access_token');
    } catch (e) {
      ultimoErro = e;
      const ra = Number(e && e.response && e.response.headers && e.response.headers['retry-after']) || 0;
      console.log(`   login admin: tentativa ${t}/5 falhou (${e && e.message})`);
      if (e && e.response && (e.response.status === 401 || e.response.status === 403)) break;   // credencial recusada: repetir nao adianta
      if (t < 5) await new Promise((r) => setTimeout(r, Math.min(Math.max(ra * 1000, t * 5000), 30000)));
    }
  }
  throw ultimoErro || new Error('login admin falhou');
}

// Lista Oficial dos 14 Gerentes de Filial
// Ordem de envio: TCA, TCG e MCD sempre por último (pedido do Vitório em 22/09/2026,
// por causa do fuso horário dessas filiais) — não mexer nessa ordem sem confirmar com ele.
const GERENTES_MAP = [
  { filial: 'ABC', gerente: 'MARCOS', whatsapp: '554588226371' },
  { filial: 'TCV', gerente: 'LEONARDO', whatsapp: '554588210792' },
  { filial: 'TBL', gerente: 'FÁBIO', whatsapp: '554388683191' },
  { filial: 'API', gerente: 'MARCELO', whatsapp: '554188317101' },
  { filial: 'TPH', gerente: 'VAGNER', whatsapp: '554188559703' },
  { filial: 'TPH', gerente: 'FÁBIO', whatsapp: '556799877931' },
  { filial: 'TSJ', gerente: 'SALDANHA', whatsapp: '551291224077' },
  { filial: 'TBE', gerente: 'DIEGO', whatsapp: '554298022298' }, // corrigido 23/09/2026: numero antigo era de outra pessoa (Edson, promotor de eventos)
  { filial: 'TPA', gerente: 'RADKE', whatsapp: '555197245332' }, // alinhado com scripts/gerentes_contatos.json em 23/09/2026
  { filial: 'TPA', gerente: 'ANDERSON', whatsapp: '555197195688' }, // idem
  { filial: 'TCA', gerente: 'BECHER', whatsapp: '556599438498' },
  { filial: 'TCG', gerente: 'DANILO', whatsapp: '556792831186' },
  { filial: 'MCD', gerente: 'CLEVERSON', whatsapp: '556599730698' },
  { filial: 'MCD', gerente: 'ADRIANO', whatsapp: '556799877927' }
];

// Nome que NAO e de supervisor de verdade: vendedores ligados direto ao gerente, venda empresa, RCAs inativos, sem supervisor (mesma regra da Matriz da TV).
// Devolve o rotulo certo para o relatorio, ou null quando e um supervisor de verdade.
function rotuloSupervisaoFalsa(nome) {
  const n = String(nome || '').trim().toUpperCase();
  if (!n || /^SEM SUPERVISOR/.test(n)) return 'Sem supervisor';
  if (/^GERENTE( |$)/.test(n)) return 'Vendedores ligados direto ao gerente';
  if (/^VENDA EMPRESA/.test(n)) return 'Venda empresa (interno)';
  if (/^RCAS INATIVOS/.test(n)) return 'RCAs inativos';
  return null;
}
// Gerente de um supervisor nas filiais divididas (fallback quando a planilha nao informa o grupo). Mesma regra de sempre, agora em um lugar so.
function gerenteDaSupervisao(filial, supNome, gerenteBase) {
  const s = (supNome || '').toUpperCase();
  if (filial === 'MCD') {
    if (s.includes('THIAGO') || s.includes('TIAGO MARTINES') || s.includes('VINICIUS') || s.includes('GERENTE MCD')) return 'Cleverson';
    if (s.includes('ALYFER') || s.includes('CARLOS ALAGUEZ') || s.includes('CLEOMAR')) return 'Adriano';
    return 'Cleverson';
  }
  if (filial === 'TPH') {
    if (s.includes('AILTON') || s.includes('EDERSON') || s.includes('EDI CARLOS') || s.includes('PRISCILA') || s.includes('GERENTE TPH')) return 'Fábio';
    if (s.includes('ALLISON') || s.includes('LUCAS') || s.includes('MAICON') || s.includes('LUIZ') || s.includes('ANDREY') || s.includes('JONATHAN') || s.includes('JEFFERSON')) return 'Vagner';
    return 'Fábio';
  }
  if (filial === 'TPA') {
    if (s.includes('LEANDRO AVILA') || s.includes('EDUARDO CABRAL')) return 'Anderson';
    return 'Radke';
  }
  return gerenteBase;
}
// Filiais onde os vendedores pertencem a mais de um gerente (hoje TPH e MCD; a planilha pode dividir outras: basta escrever SIGLA_NOME na coluna Filial).
function gerentesPorFilialDividida(repsMap) {
  const por = {};
  for (const v of Object.values(repsMap || {})) {
    if (!v || !v.filial || !v.gerente) continue;
    (por[v.filial] = por[v.filial] || new Set()).add(String(v.gerente).toUpperCase());
  }
  return new Set(Object.keys(por).filter(f => por[f].size > 1));
}
// Sempre usar esta função pra pegar a lista de gerentes (nunca GERENTES_MAP direto) --
// scripts/gerentes_contatos.json é a correção manual real de telefone (achado bug
// real em 23/09/2026: um script novo usou GERENTES_MAP direto e mandou mensagem pro
// número errado da TBE porque esse arquivo de correção não foi consultado).
function carregarGerentesComCorrecoes() {
  let gerentes = GERENTES_MAP;
  const gerPath = path.join(__dirname, '../scripts/gerentes_contatos.json');
  if (fs.existsSync(gerPath)) {
    try { gerentes = JSON.parse(fs.readFileSync(gerPath, 'utf8')); } catch (e) {}
  }
  return gerentes;
}

// 2. Carregar Mapa de Vendedores puramente da Árvore Viva do CEVEN (Zero Planilhas)
function carregarValidacaoVendedores() {
  // BASE UNICA (26/10/2026, Vitorio: "qual parte do a BASE e UMA SO vc nao entendeu"): a equipe do WhatsApp e a MESMA lista da TV, /api/tv-mostra (baixada pelo
  // workflow em mostra_equipe.json): arvore do CEVEN atualizada todo dia (supervisor de hoje), so vendedor que EXISTE no CEVEN, decisoes da Gestao de Equipe.
  // Antes lia scripts/supervisores_11_filiais_completo.json, uma 2a arvore montada por outro script direto no CEVEN (por isso TV e WhatsApp divergiam).
  // Sem o arquivo: mapa vazio -> as travas de "equipe vazia" impedem qualquer envio.
  const map = {};
  const filePath = path.join(__dirname, '..', 'mostra_equipe.json');
  let dados = null;
  try { dados = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { dados = null; }
  if (!dados || !dados.filiais) { console.error('ERRO CRÍTICO: equipe da base (/api/tv-mostra -> mostra_equipe.json) não encontrada. Nada sai.'); return map; }
  for (const [k, lista] of Object.entries(dados.filiais)) {
    const sigla = String(k).split('_')[0].toUpperCase();
    const gerentePadrao = (Object.values(FILIAIS_MAP).find((f) => f.sigla === sigla) || {}).gerente || `Gerente ${sigla}`;
    for (const v of Array.isArray(lista) ? lista : []) {
      if (!v || v.rca == null || v.na_arvore === false) continue;   // fora da arvore do CEVEN de hoje = nao existe
      const supNome = cleanName(v.supervisor || '') || 'SUPERVISÃO GERAL';
      map[`${sigla}_${v.rca}`] = { filial: sigla, gerente: gerenteDaSupervisao(sigla, supNome, gerentePadrao), supCod: '', supNome, rca: String(v.rca), nome: cleanName(v.nome || ''), canal: String(v.canal || '').toUpperCase() || 'NULO', canalBase: true, metaFat: 0, metaPos: 0 };
    }
  }
  console.log(`✅ Equipe da BASE ÚNICA (/api/tv-mostra): ${Object.keys(map).length} vendedores.`);
  return map;
}

// 2.1 Aplica a planilha "VENDEDORES AUDITADOS.xlsx" (aba MOSTRA_DISPAROS) como fonte de verdade
// manual sobre o repsMap: remove quem está marcado NÃO e corrige o supervisor de quem mudou
// de time mas ainda não foi ajustado no CEVEN. Deve ser chamado sempre depois de
// carregarValidacaoVendedores(), em todo script de disparo — não só marca própria.
function aplicarMostraDisparos(repsMap) {
  // FONTE UNICA DA EQUIPE (decisao do Vitorio, 03/10/2026): a Gestao de Equipe, servida por
  // /api/tv-mostra. O workflow baixa essa resposta em mostra_equipe.json antes do envio; a planilha
  // do Drive nao e mais lida. Sem o arquivo, nada e aplicado (igual a quando a planilha faltava).
  const filePath = path.join(__dirname, '..', 'mostra_equipe.json');
  if (!fs.existsSync(filePath)) {
    console.warn('⚠️  mostra_equipe.json (equipe de /api/tv-mostra) não encontrado — equipe NÃO aplicada.');
    return { excluidos: 0, corrigidos: 0 };
  }
  let dados;
  try { dados = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { dados = null; }
  if (!dados || !dados.filiais) {
    console.warn('⚠️  mostra_equipe.json inválido — equipe NÃO aplicada.');
    return { excluidos: 0, corrigidos: 0 };
  }
  let excluidos = 0, corrigidos = 0;
  // MACRO SOMA TUDO (Vitorio, 05/10/2026): "mostra / nao mostra" vale so para as LISTAS de varejo. Quem a planilha oculta, e quem esta so na planilha (fora da arvore do CEVEN),
  // sai do repsMap mas fica guardado em repsMap.__extrasMacro para entrar nos TOTAIS (digitado, pedidos, devolucoes, cortes, bloqueados).
  const extrasMacro = [];
  const NOMES_GRUPO = { FABIO: 'Fábio', VAGNER: 'Vagner', CLEVERSON: 'Cleverson', ADRIANO: 'Adriano', ANDERSON: 'Anderson', LEANDRO: 'Anderson', RADKE: 'Radke' };
  const nomeDoGrupo = (g) => { const k = String(g || '').toUpperCase().trim(); return k ? (NOMES_GRUPO[k] || (k.charAt(0) + k.slice(1).toLowerCase())) : ''; };
  // quem o coletor de lances NAO analisa (oculto ou lances=false): a conferencia de cobertura de cortes/bloqueados ignora (senao o envio esperaria para sempre)
  const semColetor = new Set();
  Object.defineProperty(repsMap, '__semColetor', { value: semColetor, enumerable: false, configurable: true });
  for (const sigla of Object.keys(dados.filiais)) {
    for (const r of dados.filiais[sigla]) {
      const key = `${sigla}_${r.rca}`;
      if (r.mostra === false || (r.participa && r.participa.lances === false)) semColetor.add(`${sigla}|${r.rca}`);
      const val = repsMap[key];
      if (!val) { extrasMacro.push({ filial: sigla, rca: String(r.rca), nome: r.nome || ('RCA ' + r.rca), gerente: nomeDoGrupo(r.grupo) }); continue; }
      // REPRESENTANTE (vinculo) ou flag whatsapp=false: some das listas de cobranca, mas SOMA nos totais (igual ao oculto) — Vitorio, 12/10/2026: representante nao pode ser cobrado
      // 13/10/2026: representante LIBERADO pelo juridico (Vitorio: "tudo, inclusive WhatsApp") — so a flag whatsapp=false tira da cobranca
      const repSemCobranca = !!(r.participa && r.participa.whatsapp === false);
      if (r.mostra === false || repSemCobranca) {
        extrasMacro.push({ filial: sigla, rca: String(r.rca), nome: val.nome || r.nome || ('RCA ' + r.rca), gerente: nomeDoGrupo(r.grupo) || val.gerente || '' });
        delete repsMap[key];
        excluidos++;
        continue;
      }
      // SUPERVISOR = ARVORE VIVA DO CEVEN (Vitorio, 06/10/2026: "temos que reorganizar as arvores do CEVEN diariamente, pois mudam"). A Gestao de Equipe NAO sobrescreve mais o supervisor:
      // o nome guardado nela estava velho (11 de 14 vendedores de TPA com supervisor errado) e bagunçava os envios. Mostra, grupo/gerente e canal continuam vindo da Gestao.
      // GERENTE = coluna Filial da planilha (SIGLA_NOME vira campo `grupo` em /api/tv-mostra). Decisao do Vitorio (05/10/2026): TPH e MCD sao divididos por gerente
      // em TODOS os envios. A planilha e a fonte; a lista de nomes de supervisor no codigo so vale quando a planilha nao informa o grupo.
      const grupoPlan = String(r.grupo || '').toUpperCase().trim();
      if (grupoPlan) {
        const NOMES_GERENTE = { FABIO: 'Fábio', VAGNER: 'Vagner', CLEVERSON: 'Cleverson', ADRIANO: 'Adriano', ANDERSON: 'Anderson', LEANDRO: 'Anderson', RADKE: 'Radke' };
        const nomeGer = NOMES_GERENTE[grupoPlan] || (grupoPlan.charAt(0) + grupoPlan.slice(1).toLowerCase());
        if (val.gerente !== nomeGer) { val.gerente = nomeGer; }
      }
    }
  }
  Object.defineProperty(repsMap, '__extrasMacro', { value: extrasMacro, enumerable: false, configurable: true, writable: true });
  console.log(`📋 Equipe (origem: ${dados.origem || '?'}) aplicada: ${excluidos} vendedores excluídos das listas (somam nos totais), ${extrasMacro.length - excluidos} só na planilha (somam nos totais), ${corrigidos} com supervisor ajustado.`);
  return { excluidos, corrigidos };
}

// 3. Auditoria de Campo (Compromissos & RETs)
// Texto da Gestao de Campo (11:30) de UMA filial ou de UM gerente de filial dividida. Mesmo texto de sempre; so recebe a lista de supervisores.
function textoGestaoCampo(sigla, gerente, dataRef, supervisores) {
  const countComp = supervisores.filter(x => x.fezComp).length;
  const countRet = supervisores.filter(x => x.fezRet).length;
  let msg = `🏢 *FILIAL ${sigla} — GESTÃO DE CAMPO*\n`;
  msg += `📅 ${dataRef.split('-').reverse().join('/')} • Gerente: ${gerente}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  msg += `📊 *PAINEL DE ATIVIDADES (${supervisores.length} SUPERVISORES):*\n`;
  msg += `📝 Compromissos: *${countComp} de ${supervisores.length}* lançados\n`;
  msg += `🚗 Em Rota (RET): *${countRet} de ${supervisores.length}* em campo\n\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

  supervisores.forEach(sup => {
    msg += `👤 *${sup.nome}*\n`;
    msg += `📝 Compromisso: ${sup.fezComp ? '✅ Lançado' : '❌ Não lançado'}\n`;
    if (sup.fezRet && sup.retDetalhe) {
      msg += `🚗 Rota (RET): ✅ Em campo (início às ${sup.retDetalhe.primeiroCheckin})\n`;
      msg += `└ 👥 RCA: ${sup.retDetalhe.rca}\n`;
      msg += `└ 📍 ${sup.retDetalhe.pdvs} PDV${sup.retDetalhe.pdvs > 1 ? 's' : ''} visitado${sup.retDetalhe.pdvs > 1 ? 's' : ''} • 📸 ${sup.retDetalhe.fotos} foto${sup.retDetalhe.fotos !== 1 ? 's' : ''} • Score: ${sup.retDetalhe.scoreMedio}%\n\n`;
    } else if (sup.fezRet) {
      msg += `🚗 Rota (RET): ✅ Em campo (dados sincronizando)\n\n`;
    } else {
      msg += `🚗 Rota (RET): ❌ Não iniciou (0 PDVs no sistema)\n\n`;
    }
  });
  return msg.trim();
}

async function coletarAuditoriaCampo(token, dataRef, repsMap) {
  // BASE UNICA (26/10/2026, Vitorio: "o Rosival entrou pq vc ate hoje nao fez o que te pedi... usar a base atualizada diariamente"): antes este ciclo ia AO VIVO na
  // matriz de compromissos do CEVEN, que lista todo supervisor cadastrado (inclusive sem equipe: Rosival em TCV). Agora le /api/tv-supervisores = a mesma base da TV:
  // compromissos/RET gravados pelo coletor + so supervisor com vendedor na arvore do CEVEN atualizada todo dia. Nao chama o CEVEN daqui.
  console.log(`📡 Coletando auditoria de campo da BASE para ${dataRef}...`);
  const BASE_SITE_SUP = process.env.CEVEN_FONTE_BASE_URL || 'https://ceven-cftv-matrix.pages.dev';
  const resultadoPorFilial = {};
  const porGerente = {};
  const subdivididasCampo = gerentesPorFilialDividida(repsMap);

  for (const [fKey, meta] of Object.entries(FILIAIS_MAP)) {
    let base = null;
    try { base = (await axios.get(`${BASE_SITE_SUP}/api/tv-supervisores?filial=${meta.sigla}&fresco=1`, { timeout: 30000 })).data; } catch (e) { base = null; }
    if (!base || !Array.isArray(base.supervisores) || base.data !== dataRef) { FALHAS_COLETA++; continue; }   // sem base do dia: nada sai (ateCompletar tenta de novo)
    const sups = base.supervisores.filter(s => !rotuloSupervisaoFalsa(cleanName(s.nome)));
    let countComp = 0;
    let countRet = 0;
    const supervisores = [];
    for (const s of sups) {
      if (s.fez_compromisso) countComp++;
      if (s.iniciou_ret) countRet++;
      const d = s.retDetalhe;
      supervisores.push({
        nome: cleanName(s.nome),
        fezComp: !!s.fez_compromisso,
        fezRet: !!s.iniciou_ret,
        retDetalhe: d ? { pdvs: d.pdvs, primeiroCheckin: d.primeiroCheckin, rca: cleanName(d.rca || ''), fotos: d.nFotos != null ? d.nFotos : (d.fotos || []).length, scoreMedio: d.scoreMedio } : null
      });
    }

    const texto = textoGestaoCampo(meta.sigla, meta.gerente, dataRef, supervisores);

    resultadoPorFilial[meta.sigla] = {
      fKey,
      sigla: meta.sigla,
      gerente: meta.gerente,
      totalSups: sups.length,
      countComp,
      countRet,
      supervisores,
      texto
    };

    // FILIAL DIVIDIDA (TPH, MCD): cada gerente recebe so os supervisores DELE. Gerente do supervisor = o do vendedor dele na planilha (repsMap); sem isso, a regra por nome.
    if (repsMap && subdivididasCampo.has(meta.sigla)) {
      const gerDoSup = {};
      for (const v of Object.values(repsMap)) {
        if (v && v.filial === meta.sigla && v.supNome && v.gerente) (gerDoSup[String(v.supNome).toUpperCase()] = gerDoSup[String(v.supNome).toUpperCase()] || {})[v.gerente] = ((gerDoSup[String(v.supNome).toUpperCase()] || {})[v.gerente] || 0) + 1;
      }
      const gerenteDe = (nomeSup) => {
        const cont = gerDoSup[String(nomeSup).toUpperCase()];
        if (cont) return Object.entries(cont).sort((a, b) => b[1] - a[1])[0][0];
        return gerenteDaSupervisao(meta.sigla, nomeSup, meta.gerente);
      };
      const grupos = {};
      for (const sup of supervisores) (grupos[gerenteDe(sup.nome)] = grupos[gerenteDe(sup.nome)] || []).push(sup);
      for (const [ger, lista] of Object.entries(grupos)) {
        porGerente[meta.sigla + '::' + ger.toUpperCase()] = {
          fKey, sigla: meta.sigla, gerente: ger, totalSups: lista.length,
          countComp: lista.filter(x => x.fezComp).length, countRet: lista.filter(x => x.fezRet).length,
          supervisores: lista, texto: textoGestaoCampo(meta.sigla, ger, dataRef, lista)
        };
      }
    }
  }

  // por gerente: propriedade nao enumeravel, para o consolidado (Object.values) continuar somando so as filiais
  Object.defineProperty(resultadoPorFilial, '__porGerente', { value: porGerente, enumerable: false });
  return resultadoPorFilial;
}

// 4. Coleta de Produtividade e Varejo Zerados
// =========================================================================
// TRAVA DE COMPLETUDE (Vitorio, 15/10/2026: boletim das 18:30 saiu com TBL e TCA zeradas e ABC com 1/10 do valor porque o CEVEN recusou 159 consultas (429)
// e o motor contou ZERO. "Jamais mande sem todos os dados... quando faltar rode ate finalizar... coloque travas de seguranca. TUDO TUDO TUDO").
// FALHAS_COLETA conta TODA falha da apuracao (vendedor, inativos/recorrencia, cortes/bloqueados). A coleta inteira roda de novo (rodada independente:
// nada e somado em dobro) ate sair com ZERO falhas. Passou do prazo sem completar = NAO ENVIA e avisa o Vitorio.
// =========================================================================
let FALHAS_COLETA = 0;
// TOLERANCIA (Vitorio, 19/10/2026: "preciso sempre que seja enviado os acomps... nao sao 3 clientes que vai mudar... o que nao deve ser feito e enviar
// sem fazer um check em todos os vendedores; um errinho ou outro nao tem problema"). Todo vendedor continua sendo conferido em toda rodada; o envio so
// trava se a falha for GRANDE: base fora do ar, ou mais que TOLERANCIA_VENDEDORES vendedores sem dado / com cliente positivado sem analise.
// 26/10/2026 (Vitorio: "e zerado"): TOLERANCIA ZERO. Com a base completa desde a madrugada (docs/BASE_UNICA.md), nenhum boletim sai com vendedor sem dado.
const TOLERANCIA_VENDEDORES = () => 0;
let TOTAL_VENDEDORES_RODADA = 0;
const PRAZO_COMPLETUDE_MS = Number(process.env.CEVEN_PRAZO_COMPLETUDE_MIN || 20) * 60 * 1000;
// Repete uma coleta inteira ate sair com ZERO falhas (FALHAS_COLETA) e passar na verificacao extra. SEM PRAZO: nunca desiste e nunca envia incompleto.
async function ateCompletar(nome, coleta, verifica = () => true) {
  for (let rodada = 1; ; rodada++) {
    FALHAS_COLETA = 0;
    let res = null, erro = null;
    try { res = await coleta(); } catch (e) { erro = e; FALHAS_COLETA++; }
    if (!erro && FALHAS_COLETA === 0 && verifica(res)) { console.log('✅ ' + nome + ': coleta COMPLETA na rodada ' + rodada + '.'); return res; }
    console.log('⚠️ ' + nome + ': rodada ' + rodada + ' INCOMPLETA (' + FALHAS_COLETA + ' falha(s)' + (erro ? '; ' + erro.message : '') + '). Nada sai assim: nova rodada em 60 s.');
    await new Promise((ok) => setTimeout(ok, 60000));
  }
}
async function coletarVendasCompleto(repsMap, dataRef) {
  const inicio = Date.now();
  const BASE_SITE = process.env.CEVEN_FONTE_BASE_URL || 'https://ceven-cftv-matrix.pages.dev';
  for (let rodada = 1; ; rodada++) {
    const res = await coletarVendasEZerados(repsMap, dataRef);
    const semDado = res.__semDado || []; delete res.__semDado;

    // GUARDA CONTRA SNAPSHOT VELHO / 429 (Vitório, 29/10/2026: "como assim zerado... tudo tá doido!"):
    // Se após as 13h uma filial/gerência de 5+ vendedores tiver R$ 0,00 digitado e 0 pedidos,
    // significa que a varredura central sofreu 429 e a base ficou defasada. Dispara varredura direcionada da filial!
    const relSP = R.relogioSP();
    const horaAtual = (relSP && relSP.h) != null ? relSP.h : new Date().getHours();
    let filialZeradaDetectada = false;
    if (horaAtual >= 13) {
      for (const [k, r] of Object.entries(res)) {
        if (r && r.vjTotal >= 5 && r.fatTotalDigitado === 0 && r.pedidosTotal === 0) {
          console.log(`🚨 [FILIAL ZERADA] ${r.chave || k} saiu com R$ 0,00 e 0 pedidos após as 13h (${horaAtual}h). Disparando varredura forçada para ${r.sigla}...`);
          try {
            await axios.get(`${BASE_SITE}/api/cron-varredura-central?filial=${r.sigla}&forcar=1`, { timeout: 35000 });
          } catch (e) {
            console.error(`Falha ao disparar varredura para ${r.sigla}:`, e.message);
          }
          filialZeradaDetectada = true;
          FALHAS_COLETA++;
        }
      }
    }

    if (FALHAS_COLETA === 0) { console.log(`✅ Coleta COMPLETA na rodada ${rodada}: todos os vendedores e todos os pedidos apurados.`); return { completo: true, res }; }
    // so falhas de vendedor isolado (sem dado), dentro da tolerancia: envia assim mesmo e registra quem ficou de fora
    const tol = TOLERANCIA_VENDEDORES(TOTAL_VENDEDORES_RODADA);
    if (!filialZeradaDetectada && FALHAS_COLETA === semDado.length && semDado.length <= tol) { console.log(`✅ Coleta conferiu todos os ${TOTAL_VENDEDORES_RODADA} vendedores na rodada ${rodada}; ${semDado.length} sem dado (tolerancia ${tol}): ${semDado.join(', ')}. ENVIA.`); return { completo: true, res }; }
    console.log(`⚠️ Rodada ${rodada} INCOMPLETA: ${FALHAS_COLETA} falha(s) (${semDado.length} vendedor(es) sem dado: ${semDado.slice(0, 15).join(', ')}). Nada sera enviado assim.`);
    await new Promise((ok) => setTimeout(ok, filialZeradaDetectada ? 15000 : 60000));   // se foi filial zerada revarrida, 15 s bastam para rechecar
  }
}

let FONTE_DIGITADO = '';   // 12/11/2026: fonte do digitado no boletim (Clube da Venda = origem; Winthor = codigos que o Clube nao tem)
async function coletarVendasEZerados(repsValidationMap, dataRef) {
  console.log(`📡 Coletando produtividade e vendedores de varejo para ${dataRef}...`);
  // base relida a cada rodada (26/10/2026)
  { fonteBase.limpar(); RESPOSTAS_OK.clear(); const rb = await fonteBase.carregarBase(Object.keys(FILIAIS_MAP), dataRef); console.log(`🗄️ Base única: ${rb.ligada ? rb.rcas + ' RCAs de ' + rb.filiais + ' filiais carregados (idade máx. ' + rb.max_idade_s + 's)' : 'DESLIGADA (CEVEN_FONTE_BASE=0)'}`); }
  // Antes lia public/reps_data.json (estático, 13 dias desatualizado). Deriva do repsValidationMap.
  const reps = Object.values(repsValidationMap).map(v => ({ codigo: v.rca, nome: v.nome, filial: v.filial }))
    // ocultos e vendedores so da planilha: somam nos TOTAIS, nunca nas listas/contagens de varejo (macroOnly)
    .concat((repsValidationMap.__extrasMacro || []).map(e => ({ codigo: e.rca, nome: e.nome, filial: e.filial, gerente: e.gerente, macroOnly: true })));

  // Resultado vazio de uma filial (ou de UM gerente de uma filial dividida).
  const novoResultado = (sigla, gerente, chave) => ({
    sigla, gerente, chave: chave || sigla,
    fatTotalDigitado: 0, pedidosTotal: 0, visitasReal: 0, visitasProg: 0,
    vjTotal: 0, vjCom: 0, vjSem: 0, asTotal: 0, asCom: 0, asSem: 0,
    inativosRota: 0, inativosRecuperados: 0, recorrenciaPositivados: 0,
    cortesValor: 0, cortesQtd: 0, bloqueadosValor: 0, bloqueadosQtd: 0, itensCortados: [],
    devolucoesValor: 0, devFaltam: 0, supervisores: {}
  });
  const filialResult = {};
  for (const [fKey, meta] of Object.entries(FILIAIS_MAP)) filialResult[meta.sigla] = novoResultado(meta.sigla, meta.gerente);
  // FILIAIS DIVIDIDAS (decisao do Vitorio, 05/10/2026: "precisa respeitar as hierarquias em todos"): onde ha mais de um gerente entre os vendedores
  // (hoje TPH e MCD), cada gerente tem o SEU resultado, so com a hierarquia dele. Chave = SIGLA::GERENTE (maiusculo).
  const subdivididas = gerentesPorFilialDividida(repsValidationMap);
  const obtemRes = (sigla, gerente) => {
    if (!subdivididas.has(sigla)) return filialResult[sigla];
    const nomeG = String(gerente || '').trim() || (FILIAIS_MAP[Object.keys(FILIAIS_MAP).find(k => FILIAIS_MAP[k].sigla === sigla)] || {}).gerente || sigla;
    const chave = sigla + '::' + nomeG.toUpperCase();
    if (!filialResult[chave]) filialResult[chave] = novoResultado(sigla, nomeG, chave);
    return filialResult[chave];
  };

  // MACRO SOMA TUDO (Vitorio, 31/10/2026): devolucao de codigos fora da arvore. Filial dividida: sem gerente dono, entra so no total geral (nunca rateia).
  for (const [, meta] of Object.entries(FILIAIS_MAP)) {
    const mf = fonteBase.macroDaFilial(meta.sigla); const v = (mf && Number(mf.dev_dia)) || 0;
    if (subdivididas.has(meta.sigla)) filialResult[meta.sigla].devMacroSemGerente = v; else filialResult[meta.sigla].devolucoesValor += v;
  }
  const rcasComPedido = [];
  // MOTOR LE A BASE (Vitorio, 15/10/2026: "resolve!!!"): o 17:00 e o 18:30 sairam zerados porque o motor perguntava ao CEVEN o historico de cada cliente
  // na hora do envio (429). Inativos reativados e recorrencia vem dos LANCES do dia (Resgate de Inativo e Defesa da Recorrencia, conferidos e com prova);
  // cortes e bloqueados vem de /api/pedidos-dia (a analise que o coletor de lances grava a cada 5 min). Falha em qualquer leitura = rodada incompleta.
  const BASE_SITE = process.env.CEVEN_FONTE_BASE_URL || 'https://ceven-cftv-matrix.pages.dev';
  const lerSite = async (rota) => { try { const r = await axios.get(BASE_SITE + rota, { timeout: 90000 }); return r.data; } catch (e) { return null; } };
  const lancesDia = await lerSite('/api/brasileirao-lances?dia=' + dataRef);
  const pedidosDia = await lerSite('/api/pedidos-dia?dia=' + dataRef);
  // DIGITADO = PEDIDOS GRAVADOS (Vitorio, 12/11/2026: boletim 18:30 de 11/11 saiu com R$ 1,5 mi; os pedidos do dia eram R$ 5,1 mi). Mesma fonte do JOTA (pedido_status:
  // Winthor + historico, inclui loja Mondelez e digitados no Winthor). A produtividade do CEVEN so vale se essa leitura falhar.
  const somaPed = await lerSite('/api/pedidos-dia?soma=1&dia=' + dataRef);
  const pedPorRca = new Map(); const pedUsados = new Set();
  FONTE_DIGITADO = somaPed && somaPed.fonte === 'clube+winthor' && somaPed.clube_lido_em ? `_Pedidos colocados no Clube da Venda (lido às ${new Date(somaPed.clube_lido_em).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}) + Winthor. Pedido colocado ainda não é faturado._` : (somaPed ? '_Digitado: pedidos do Winthor._' : '');
  if (somaPed && Array.isArray(somaPed.rcas)) for (const x of somaPed.rcas) pedPorRca.set(String(x.filial).toUpperCase() + '_' + x.rca, x);
  else { console.log('⚠️ Base: soma dos pedidos do dia indisponivel'); FALHAS_COLETA++; }
  if (!lancesDia || !Array.isArray(lancesDia.lances)) { console.log('⚠️ Base: lances do dia indisponiveis'); FALHAS_COLETA++; }
  if (!pedidosDia || !Array.isArray(pedidosDia.pedidos)) { console.log('⚠️ Base: pedidos do dia indisponiveis'); FALHAS_COLETA++; }
  const inatPorRca = {}, recPorRca = {};
  for (const l of (lancesDia && lancesDia.lances) || []) {
    const k = String(l.filial || '').toUpperCase() + '_' + l.rca, tipo = String(l.chave || '').replace(/^[A-Z]{3}\|/, '').split('|')[0];
    if (tipo === 'gol_inativo') inatPorRca[k] = (inatPorRca[k] || 0) + 1;
    if (l.nivel === 'defesa') recPorRca[k] = (recPorRca[k] || 0) + 1;
  }
  TOTAL_VENDEDORES_RODADA = reps.filter((r) => !r.macroOnly).length;
  const RCAS_SEM_DADO = [];   // TRAVA (Vitorio, 15/10/2026: "jamais mande sem todos os dados"): qualquer vendedor sem dado bloqueia o envio
  FALHAS_COLETA = 0;
  const BATCH = 8;
  for (let i = 0; i < reps.length; i += BATCH) {
    const lote = reps.slice(i, i + BATCH);
    await Promise.all(lote.map(async rca => {
      const fSigla = (rca.filial || '').toUpperCase();
      const filEntry = Object.entries(FILIAIS_MAP).find(([k, v]) => v.sigla === fSigla);
      if (!filEntry) return;

      const fKey = filEntry[0];
      const resFil = obtemRes(fSigla, (repsValidationMap[fSigla + '_' + rca.codigo] || {}).gerente || rca.gerente);

      try {
        const [diaData, finData, devData] = await Promise.all([
          safeGet(`${CEVEN_BASE}/api/rca/produtividade?filial=${fKey}&id=${rca.codigo}`),
          safeGet(`${CEVEN_BASE}/api/rca/dashboard?filial=${fKey}&id=${rca.codigo}`),
          // 26/10/2026: devolucao do dia NAO trava o relatorio (17:00 ficou 50 min esperando 274 listas). Sem a lista na base: a linha sai 'aguardando', sem numero.
          safeGet(`${CEVEN_BASE}/api/rca/devolucoes?filial=${fKey}&id=${rca.codigo}`).catch(() => null)
        ]);

        const dia = diaData?.dia || {};
        const fin = finData?.financeiro || {};
        const pos = finData?.positivacao || {};
        if (!Array.isArray(devData)) resFil.devFaltam++;
        const devs = Array.isArray(devData) ? devData : [];

        const prog = parseInt(dia.total_programado || dia.visitas_programadas || 0, 10);
        const metaFat = parseFloat(fin.meta || 0);
        const metaPos = parseInt(pos.meta || 0, 10);
        const pw = pedPorRca.get(fSigla + '_' + rca.codigo); if (pw) pedUsados.add(fSigla + '_' + rca.codigo);
        const dig = pedPorRca.size ? (pw ? Number(pw.v) || 0 : 0) : parseFloat(dia.dig_pedido || 0);
        const posDia = parseInt(dia.positivacao || 0, 10);
        const visReal = parseInt(dia.visitas_na_rota || 0, 10);
        const visVend = parseInt(dia.visitas_com_venda || 0, 10);
        const pedTot = pedPorRca.size ? (pw ? Number(pw.n) || 0 : 0) : Math.max(parseInt(dia.total_pedidos || 0, 10), posDia, visVend, dig > 0 ? 1 : 0);

        // Faturamento e pedidos totais da filial (todos os RCAs/canais)
        resFil.fatTotalDigitado += dig;
        resFil.pedidosTotal += pedTot;
        if (dig > 0 || pedTot > 0) {
          rcasComPedido.push({ filial: fSigla, fKey, chave: resFil.chave, codigo: rca.codigo, nome: cleanName(rca.nome), macroOnly: !!rca.macroOnly });
        }
        
        // Devoluções reais que entraram no dia de hoje (dataRef)
        devs.filter(d => d.data === dataRef).forEach(d => {
          resFil.devolucoesValor += Math.abs(parseFloat(d.vl_devolvido || d.valor || 0));
        });

        // KPI Estrito de Força de Vendas e Visitas de Rota
        const valKey = `${fSigla}_${rca.codigo}`;
        const valInfo = repsValidationMap[valKey] || { canal: 'VJ', supNome: 'SUPERVISÃO GERAL', nome: cleanName(rca.nome) };
        const supNome = valInfo.supNome;
        const canal = valInfo.canal;

        // Considera TODO vendedor classificado como varejo (VJ/FARMA/PET VJ/ESP),
        // independente de meta cadastrada ou tamanho da rota hoje (pedido do Vitório
        // em 23/09/2026: "dados completos... tudo que eu classifiquei como varejo").
        if (!rca.macroOnly && isCanalVarejo(canal)) {
          resFil.visitasReal += visReal;
          resFil.visitasProg += prog;

          if (!resFil.supervisores[supNome]) {
            resFil.supervisores[supNome] = {
              vjTot: 0, vjCom: 0, vjSem: 0,
              asTot: 0, asCom: 0, asSem: 0,
              zeradosVj: []
            };
          }
          const s = resFil.supervisores[supNome];
          const hasVenda = (dig > 0 || posDia > 0 || visVend > 0);

          resFil.vjTotal++;
          s.vjTot++;
          if (hasVenda) {
            resFil.vjCom++;
            s.vjCom++;
            // inativos da rota: do roteiro (base); reativados e recorrencia: dos lances do dia (base). Nada vai ao CEVEN por cliente.
            try {
              const clients = await safeGet(`${CEVEN_BASE}/api/rca/roteiro-hoje?filial=${fKey}&id=${rca.codigo}`) || [];
              const dataLimite = new Date();
              dataLimite.setDate(dataLimite.getDate() - 30);
              for (const c of clients) if (!c.data_ultima_compra || new Date(c.data_ultima_compra) < dataLimite) resFil.inativosRota++;
            } catch (e) { FALHAS_COLETA++; }
            resFil.inativosRecuperados += inatPorRca[valKey] || 0;
            resFil.recorrenciaPositivados += recPorRca[valKey] || 0;
          } else {
            resFil.vjSem++;
            s.vjSem++;
            s.zeradosVj.push({
              rca: rca.codigo,
              nome: cleanName(rca.nome),
              visReal,
              prog
            });
          }
        }
      } catch (e) {
        console.error(`[ERRO RCA ${rca.codigo} - ${fSigla}]:`, e.message);
        RCAS_SEM_DADO.push(`${fSigla} ${rca.codigo}`);
        FALHAS_COLETA++;
      }
    }));
  }

  // 2. Cortes e Pedidos Bloqueados de Hoje — DA BASE (/api/pedidos-dia). Cada PEDIDO entra UMA vez (pelo numero); o dono e o RCA do prefixo do numero.
  // MACRO SOMA TUDO: pedido de codigo fora da equipe (loja, digitado no Winthor) soma na filial; filial dividida sem gerente dono entra so no total geral (nunca rateia)
  for (const [k, x] of pedPorRca) {
    if (pedUsados.has(k)) continue;
    const sig = String(x.filial).toUpperCase(); if (!filialResult[sig]) continue;
    if (subdivididas.has(sig)) { filialResult[sig].digMacroSemGerente = (filialResult[sig].digMacroSemGerente || 0) + (Number(x.v) || 0); filialResult[sig].pedMacroSemGerente = (filialResult[sig].pedMacroSemGerente || 0) + (Number(x.n) || 0); }
    else { filialResult[sig].fatTotalDigitado += Number(x.v) || 0; filialResult[sig].pedidosTotal += Number(x.n) || 0; }
  }
  console.log(`🔍 Cortes e Bloqueados da base: ${((pedidosDia && pedidosDia.pedidos) || []).length} pedidos de hoje analisados pelo coletor.`);
  const PEDIDOS_APURADOS = new Set();
  const donosPorCodigo = new Map(rcasComPedido.map(x => [String(x.codigo), x]));
  const codigosConhecidos = [...donosPorCodigo.keys()];
  // COBERTURA: todo vendedor com pedido hoje (que participa dos lances) precisa ter os clientes positivados analisados; senao a rodada e incompleta
  const analisados = (pedidosDia && pedidosDia.analisados) || {};
  let semCobertura = 0;
  for (const x of rcasComPedido) {
    if (x.macroOnly || (repsValidationMap.__semColetor && repsValidationMap.__semColetor.has(x.filial + '|' + x.codigo))) continue;
    const rot = fonteBase.lerBaseReserva(`${CEVEN_BASE}/api/rca/roteiro-hoje?filial=${x.fKey}&id=${x.codigo}`) || [];
    const positivados = (Array.isArray(rot) ? rot : []).filter(c => c.status === 'POSITIVADO' || c.status === 'EFETIVADO').length;
    if ((analisados[x.filial + '|' + x.codigo] || 0) < positivados) semCobertura++;
  }
  if (semCobertura) {
    const tolC = TOLERANCIA_VENDEDORES(rcasComPedido.length);
    if (semCobertura > tolC) { console.log(`⚠️ Cortes/bloqueados: ${semCobertura} vendedor(es) com clientes positivados ainda sem analise na base (tolerancia ${tolC}; o coletor analisa a cada 5 min).`); FALHAS_COLETA++; }
    else console.log(`ℹ️ Cortes/bloqueados: ${semCobertura} vendedor(es) com cliente positivado sem analise (dentro da tolerancia ${tolC}): segue o envio.`);
  }
  const semInfoCorte = ((pedidosDia && pedidosDia.pedidos) || []).filter(p => !p.tem_corte_info).length;
  if (semInfoCorte) { console.log(`⚠️ Cortes: ${semInfoCorte} pedido(s) analisados antes da versao com corte; aguardando a nova analise do coletor.`); if (process.env.CEVEN_DESTINO_ATUAL !== 'dry_run') FALHAS_COLETA++; }   // ensaio (dry_run, nao envia nada) so avisa
  for (const v of ((pedidosDia && pedidosDia.pedidos) || [])) {
    const numPed = String(v.num);
    if (PEDIDOS_APURADOS.has(numPed)) continue;
    PEDIDOS_APURADOS.add(numPed);
    const codDono = donoDoPedido(numPed, codigosConhecidos) || String(v.rca);
    const dono = donosPorCodigo.get(codDono);
    let resFil = dono ? filialResult[dono.chave || dono.filial] : null;
    if (!resFil) resFil = obtemRes(v.filial, (repsValidationMap[v.filial + '_' + v.rca] || {}).gerente);
    if (!resFil) continue;
    const nomeDono = dono ? dono.nome : 'RCA ' + codDono;
    const cat = (v.categoria_corte || '').toUpperCase();
    const itensCort = v.itens_cortados || [];
    const vlOrig = parseFloat(v.total_clube || v.valor_original || 0);
    const vlFat = parseFloat(v.vl_faturado_winthor || 0);
    if (v.status_pedido === 'BLOQUEADO') {
      resFil.bloqueadosQtd++;
      resFil.bloqueadosValor += (vlFat > 0 ? vlFat : vlOrig);
    }
    const temCorte = (cat !== '' && cat !== 'SEM CORTE') || itensCort.length > 0;
    if (temCorte) {
      let valorCorte = 0;
      if (vlOrig > vlFat && vlFat > 0) valorCorte = vlOrig - vlFat;
      else if (itensCort.length > 0) {
        itensCort.forEach(it => { if (Number(it.preco) > 0) valorCorte += (it.qt_cortada || 0) * Number(it.preco); });
        if (!(valorCorte > 0) && Number(v.vl_perdido_logistica) > 0) valorCorte = Number(v.vl_perdido_logistica);
      }
      if (valorCorte > 0) {
        resFil.cortesQtd++;
        resFil.cortesValor += valorCorte;
        resFil.itensCortados.push({ rca: codDono, vendedor: nomeDono, cliente: '', pedido: v.num, tipo: cat || 'CORTE IDENTIFICADO', valorCorte: Math.round(valorCorte * 100) / 100, itens: itensCort });
      }
    }
  }

  // filial dividida: some a linha 'da filial inteira' (vazia); ficam so as linhas por gerente
  for (const sg of subdivididas) delete filialResult[sg];
  Object.defineProperty(filialResult, '__semDado', { value: RCAS_SEM_DADO, enumerable: false, configurable: true });   // nao vira 'filial' no relatorio
  return filialResult;
}

// 3B. Enriquecimento de Canal Real (area_atuacao) — sobrescreve o canal:'VJ' hardcoded
// pelo valor real do CEVEN. Valores observados até 22/09/2026: VJ, AS, SUP, ESP, ou nulo
// (~35% dos cadastros não têm area_atuacao preenchida no CEVEN — tratado como 'NULO').
function comTimeoutForcadoCanal(promessa, ms) {
  return Promise.race([promessa, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
}

async function enriquecerCanalReal(repsValidationMap) {
  // 26/10/2026: o canal ja vem da BASE (/api/tv-mostra = canal do CEVEN conferido no cadastro). Nada de SQLite local nem cadastro ao vivo.
  { const vs = Object.values(repsValidationMap || {}).filter((v) => v && v.rca); if (vs.length && vs.every((v) => v.canalBase)) return repsValidationMap; }
  // 1ª fonte: rca_segmentos (banco local, populado por scripts/extrair_segmentos_rcas.js).
  // Muito mais rápido e confiável que bater na API ao vivo pra cada um dos 500+ vendedores
  // — já vimos travar/falhar em massa pra uma filial inteira sem aviso (ex: TBL 22/09).
  // Só cai pra API ao vivo quem não estiver na tabela local (contratado recente, etc).
  const resolvidos = new Set();
  // 0ª FONTE (13/10/2026, 07:45): o CANAL vem da GESTAO DE EQUIPE (mostra_equipe.json, a fonte unica). Antes, com o CEVEN no pico, as 550 chamadas
  // /representante/{rca} davam timeout, o canal virava 'NULO' e 8 das 11 filiais saiam da abertura "sem dados". So cai para o CEVEN quem a Gestao nao conhece.
  try {
    const fsG = require('fs'), pathG = require('path');
    const arq = pathG.join(__dirname, '..', 'mostra_equipe.json');
    if (fsG.existsSync(arq)) {
      const g = JSON.parse(fsG.readFileSync(arq, 'utf8'));
      let n = 0;
      for (const [sig, lista] of Object.entries((g && g.filiais) || {})) for (const r of lista || []) {
        const key = `${String(sig).split('_')[0].toUpperCase()}_${r.rca}`;
        const val = repsValidationMap[key];
        const canal = String(r.canal || '').trim().toUpperCase();
        if (val && canal) { val.canal = canal; resolvidos.add(key); n++; }
      }
      console.log(`🏷️ Canal vindo da Gestão de Equipe: ${n} contas (sem ir ao CEVEN).`);
    }
  } catch (e) { console.warn('⚠️ Não consegui ler o canal da Gestão:', e.message); }
  try {
    const path = require('path');
    const Database = require('better-sqlite3');
    const dbPath = path.join(__dirname, '..', 'analises', 'pedidos_historico_ceven.db');
    if (require('fs').existsSync(dbPath)) {
      const db = new Database(dbPath, { readonly: true });
      const rows = db.prepare('SELECT filial_sigla, rca_id, area_atuacao FROM rca_segmentos').all();
      db.close();
      const canalLocal = {};
      rows.forEach(r => { canalLocal[`${r.filial_sigla}_${r.rca_id}`] = r.area_atuacao || 'NULO'; });
      Object.entries(repsValidationMap).forEach(([key, val]) => {
        const chave = `${val.filial}_${val.rca}`;
        if (!resolvidos.has(key) && canalLocal[chave] !== undefined) {
          val.canal = canalLocal[chave] || 'NULO';
          resolvidos.add(key);
        }
      });
    }
  } catch (e) {
    console.warn('⚠️ Não consegui ler rca_segmentos local, caindo pra API ao vivo pra todo mundo:', e.message);
  }

  // 2ª fonte: API ao vivo, só pra quem não foi resolvido pela tabela local
  const faltantes = Object.entries(repsValidationMap).filter(([key]) => !resolvidos.has(key));
  const BATCH = 20;
  for (let i = 0; i < faltantes.length; i += BATCH) {
    const lote = faltantes.slice(i, i + BATCH);
    await Promise.all(lote.map(async ([key, val]) => {
      const filEntry = Object.entries(FILIAIS_MAP).find(([k, v]) => v.sigla === val.filial);
      if (!filEntry) return;
      const fKey = filEntry[0];
      const resultado = await comTimeoutForcadoCanal(
        axios.get(`${CEVEN_BASE}/api/filiais/${fKey}/representante/${val.rca}`, { timeout: 6000 }).catch(() => null),
        7000
      );
      val.canal = resultado?.data?.area_atuacao || 'NULO';
    }));
  }
  return repsValidationMap;
}

// 4A. Leitura das Diretrizes Operacionais Dinâmicas
function carregarDiretrizesOperacionais(cliOverrides = {}) {
  const cfgPath = path.join(__dirname, '../config/diretrizes_operacionais.json');
  let config = {
    cnae_foco: {
      codigo: '5611',
      descricao: 'Restaurantes e Similares',
      ratios_por_filial: {
        TPH: 2.15, MCD: 3.80, TCV: 3.20, API: 2.10, ABC: 2.50,
        TSJ: 1.85, TCA: 3.60, TBE: 1.35, TCG: 3.90, TBL: 1.45, TPA: 1.95
      }
    },
    produtos_foco: [],
    campanhas_ativas: [],   // Campanha VOLTA COMIGO retirada de todas as mensagens e totais do WhatsApp (Vitorio, 12/10/2026: tirar da conta de amanha e para sempre)
    controles_dia: {
      silenciar_ciclos: []
    }
  };

  if (fs.existsSync(cfgPath)) {
    try {
      config = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch (e) {
      console.warn('⚠️ Erro ao ler config/diretrizes_operacionais.json:', e.message);
    }
  }

  // Overrides via argumentos de linha de comando
  if (cliOverrides['cnae-foco']) {
    config.cnae_foco = config.cnae_foco || {};
    config.cnae_foco.codigo = String(cliOverrides['cnae-foco']).trim();
  }
  if (cliOverrides['cnae-desc']) {
    config.cnae_foco = config.cnae_foco || {};
    config.cnae_foco.descricao = String(cliOverrides['cnae-desc']).trim();
  }
  if (cliOverrides['produtos-foco']) {
    const prods = String(cliOverrides['produtos-foco']).split(',').map(p => p.trim()).filter(Boolean);
    config.produtos_foco = prods.map(p => ({ nome: p, tag: p.toUpperCase(), motivo: 'Foco prioritário do dia' }));
  }
  if (cliOverrides['silenciar-ciclo']) {
    config.controles_dia = config.controles_dia || {};
    config.controles_dia.silenciar_ciclos = config.controles_dia.silenciar_ciclos || [];
    config.controles_dia.silenciar_ciclos.push(String(cliOverrides['silenciar-ciclo']).trim());
  }

  return config;
}

// 4B. Coleta Dinâmica de Abertura Matinal (Exclusivo Varejo Estrito)
// ABERTURA COMPLETA OU AVISADA (13/10/2026): o ciclo das 07:45 foi enviado com 3 das 11 filiais, sem nenhum aviso, e o Vitorio quase encaminhou para a diretoria.
// Agora: ate 3 coletas; se ainda faltar filial, o texto abre com a faixa "DADOS INCOMPLETOS - nao encaminhar" dizendo quais.
const FILIAIS_ESPERADAS_ABERTURA = () => [...new Set(Object.values(FILIAIS_MAP).map((f) => f.sigla))];
function filiaisSemDadosAbertura(ab) {
  const com = new Set(Object.values((ab && ab.dadosAbertura) || {}).filter((b) => b && b.visitas > 0).map((b) => b.sigla));
  return FILIAIS_ESPERADAS_ABERTURA().filter((sg) => !com.has(sg));
}
async function recarregaBaseDoDia(rotulo) {
  // 26/10/2026: a base e relida a CADA tentativa (antes 1x so, antes das tentativas: faltando vendedor, repetia para sempre com os mesmos dados)
  fonteBase.limpar(); RESPOSTAS_OK.clear();
  const rb = await fonteBase.carregarBase(Object.keys(FILIAIS_MAP), R.hojeSP());
  console.log('🗄️ Base única (' + rotulo + '): ' + rb.rcas + ' RCAs de ' + rb.filiais + ' filiais');
}
async function coletarAberturaVarejo(repsValidationMap, diretrizes = null) {
  // TRAVA DE COMPLETUDE (15/10/2026): repete ate TODAS as filiais e TODOS os vendedores lidos; nunca sai com "dados incompletos"
  // 26/10/2026 (Vitorio: "nao da para enviar faltando dados para ninguem"): tambem espera o numero unico (/api/totais-dia) com TODOS os vendedores lidos.
  return ateCompletar('Abertura', async () => { await recarregaBaseDoDia('abertura'); return coletarAberturaVarejoUmaVez(repsValidationMap, diretrizes); }, (res) => { res.faltam = filiaisSemDadosAbertura(res); if (!res.totaisCompletos) console.log('  numero unico ainda incompleto: ' + res.totaisLidos + ' vendedores lidos'); return res.faltam.length === 0 && res.totaisCompletos; });
}
async function coletarAberturaVarejoUmaVez(repsValidationMap, diretrizes = null) {
  const dir = diretrizes || carregarDiretrizesOperacionais();
  const cnaeCodigo = dir?.cnae_foco?.codigo || '5611';
  const cnaeDesc = dir?.cnae_foco?.descricao || 'Restaurantes e Similares';
  const ratiosCnae = dir?.cnae_foco?.ratios_por_filial || {
    TPH: 2.15, MCD: 3.80, TCV: 3.20, API: 2.10, ABC: 2.50,
    TSJ: 1.85, TCA: 3.60, TBE: 1.35, TCG: 3.90, TBL: 1.45, TPA: 1.95
  };

  console.log(`📡 Coletando dados da rota de abertura matinal para Varejo (CNAE Foco: ${cnaeCodigo} · ${cnaeDesc})...`);
  // Antes lia public/reps_data.json (arquivo estático, ficou 13 dias desatualizado --
  // achado em 23/09/2026). Agora deriva direto do repsValidationMap (árvore viva +
  // MOSTRA_DISPAROS já aplicados), sempre fresco na execução atual.
  const reps = Object.values(repsValidationMap).map(v => ({ codigo: v.rca, nome: v.nome, filial: v.filial }));

  const dataLimite = new Date();
  dataLimite.setDate(dataLimite.getDate() - 30);

  // 26/10/2026: o "de N (Total)" somava TODAS as contas da arvore (gerente, AS, supervisor) ao lado do varejo: outro universo, numero que nenhuma tela mostrava. Removido.
  // Vendedores em rota e visitas planejadas agora vem de /api/totais-dia: o MESMO numero da TV, da Matriz e do celular.
  let TOTAIS = null;
  try {
    const r = await axios.get(`${process.env.CEVEN_FONTE_BASE_URL || 'https://ceven-cftv-matrix.pages.dev'}/api/totais-dia`, { timeout: 30000 });
    if (r.data && r.data.brasil) TOTAIS = r.data;
  } catch (e) { FALHAS_COLETA++; }

  // resultado é indexado por chave composta "SIGLA::gerente" pra permitir separar
  // MCD e TPH em dois blocos (um por gerente) em vez de um bloco só com "/".
  const resultado = {};
  const getOrCriarBloco = (fSigla, gerente) => {
    const chave = `${fSigla}::${gerente}`;
    if (!resultado[chave]) {
      resultado[chave] = { sigla: fSigla, gerente, vjs: 0, visitas: 0, inativos: 0, rec: 0, prospects: 0 };
    }
    return resultado[chave];
  };

  const vjsValidos = reps.filter(r => {
    const fSigla = (r.filial || '').toUpperCase();
    const val = repsValidationMap[fSigla + '_' + r.codigo];
    return val && isCanalVarejo(val.canal);
  });

  const BATCH = 30;
  for (let i = 0; i < vjsValidos.length; i += BATCH) {
    const lote = vjsValidos.slice(i, i + BATCH);
    await Promise.all(lote.map(async rca => {
      const fSigla = (rca.filial || '').toUpperCase();
      const filEntry = Object.entries(FILIAIS_MAP).find(([k, v]) => v.sigla === fSigla);
      if (!filEntry) return;
      const fKey = filEntry[0];
      const valInfo = repsValidationMap[fSigla + '_' + rca.codigo] || {};
      const gerente = valInfo.gerente || FILIAIS_MAP[fKey].gerente;
      const rFil = getOrCriarBloco(fSigla, gerente);

      try {
        const url = `${CEVEN_BASE}/api/rca/roteiro-hoje?filial=${fKey}&id=${rca.codigo}`;
        // BASE UNICA PRIMEIRO, depois CEVEN com 3 tentativas (13/10/2026 07:45: axios cru de 6 s dava timeout no pico e 8 das 11 filiais saiam 'sem dados')
        const clients = (await safeGet(url, 3, 20000)) || [];

        // Isolar a sincronização oficial mais recente (Clube da Venda)
        let rotaOficial = clients.filter(c => c.id >= 1083000 && c.id < 1085000);
        if (rotaOficial.length === 0) {
          const seen = new Set();
          const sorted = [...clients].sort((a, b) => b.id - a.id);
          rotaOficial = [];
          sorted.forEach(c => {
            if (!seen.has(c.id_cliente)) {
              seen.add(c.id_cliente);
              rotaOficial.push(c);
            }
          });
          rotaOficial.reverse();
        }

        // Conta TODO vendedor classificado como varejo (VJ/FARMA/PET VJ/ESP), mesmo
        // com poucas ou nenhuma visita hoje -- antes só contava com >=5 visitas
        // planejadas, escondendo gente real da conta (pedido do Vitório em 23/09/2026:
        // "dados completos... tudo que eu classifiquei como varejo").
        {
          // "Vendedores Varejo em Rota" = so quem TEM rota hoje (13/10/2026: dizia 315 e eram 292 com rota; os outros 23 estavam sem roteiro hoje)
          if (rotaOficial.length > 0) rFil.vjs++;
          rFil.visitas += rotaOficial.length;
          rotaOficial.forEach(c => {
            if (!c.data_ultima_compra || new Date(c.data_ultima_compra) < dataLimite) {
              rFil.inativos++;
            }
            if ((c.focos || []).some(f => (f.industria_foco || '').toUpperCase().includes('RECORRENCIA'))) {
              rFil.rec++;
            }
          });
        }
      } catch (e) {
        // API falhou para esse RCA: NAO conta como 'em rota' (nao ha como provar) -- a filial inteira sem leitura sai com a faixa DADOS INCOMPLETOS.
        rFil.falhas = (rFil.falhas || 0) + 1;
        FALHAS_COLETA++;
      }
    }));
  }

  let totVj = 0, totVis = 0, totInat = 0, totRec = 0;
  Object.values(resultado).forEach(r => {
    // numero unico (/api/totais-dia): grupo do gerente (TPH/MCD) ou a filial inteira. Sem ele: "sem dado", nunca a conta propria. CNAE estimado (visitas x fator) removido em 26/10/2026.
    const tf = TOTAIS && TOTAIS.filiais && TOTAIS.filiais[r.sigla];
    const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    const grupos = tf && tf.grupos ? Object.entries(tf.grupos) : [];
    const tg = grupos.length > 1 ? (grupos.find(([g]) => norm(r.gerente).split(/\s+/)[0] === norm(g)) || [])[1] : tf;
    r.vjsRota = tg ? tg.com_rota : null; r.visProg = tg ? tg.programadas : null; r.totCompleto = !!(tg && tg.completo);
    totVj += r.vjs;
    totVis += r.visitas;
    totInat += r.inativos;
    totRec += r.rec;
  });

  const pctInatGeral = totVis > 0 ? ((totInat / totVis) * 100).toFixed(1).replace('.', ',') : '0,0';
  const pctRecGeral = totVis > 0 ? ((totRec / totVis) * 100).toFixed(1).replace('.', ',') : '0,0';

  const dataFormatada = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  const dataCapitalizada = dataFormatada.charAt(0).toUpperCase() + dataFormatada.slice(1);

  const quinzenaEmoji = new Date().getDate() <= 15 ? '🟡' : '🔴';
  const quinzenaLabel = new Date().getDate() <= 15 ? 'Alerta Preventivo' : 'Última Chance do Mês';

  let msg = `🌅 *ABERTURA MATINAL DE OPERAÇÃO (07:45)*\n`;
  msg += `📅 ${dataCapitalizada} • Grupo Triunfante\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  msg += `📌 *PANORAMA GERAL*\n`;
  const TB = TOTAIS && TOTAIS.brasil, nvb = (v) => (v == null ? 'sem dado' : Number(v).toLocaleString('pt-BR'));
  msg += `👥 *Vendedores Varejo em Rota:* ${nvb(TB && TB.com_rota)}\n`;
  msg += `📍 *Visitas Planejadas (Varejo):* ${nvb(TB && TB.programadas)} PDVs\n`;
  msg += `${quinzenaEmoji} *${quinzenaLabel}:* ${totInat.toLocaleString('pt-BR')} PDVs (${pctInatGeral}% da rota)\n`;
  msg += `🔄 *Recorrência na rota:* ${totRec.toLocaleString('pt-BR')} PDVs (${pctRecGeral}%)\n`;
  msg += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `🏢 *POR FILIAL (VAREJO)*\n\n`;

  // Ordenar filiais por volume de visitas
  const filiaisOrd = Object.values(resultado).sort((a, b) => (b.visProg || 0) - (a.visProg || 0));
  filiaisOrd.forEach(f => {
    const pInat = f.visitas > 0 ? ((f.inativos / f.visitas) * 100).toFixed(1).replace('.', ',') : '0,0';
    const pRec = f.visitas > 0 ? ((f.rec / f.visitas) * 100).toFixed(1).replace('.', ',') : '0,0';

    msg += `📍 *${f.sigla} — ${f.gerente.toUpperCase()}*\n`;
    msg += `• Vendedores: ${nvb(f.vjsRota)} • Visitas: ${nvb(f.visProg)}\n`;
    msg += `• Sem compra +30d: ${f.inativos} (${pInat}%) • Recorrência: ${f.rec} (${pRec}%)\n\n`;
  });

  return { textoAbertura: msg.trim(), dadosAbertura: resultado, cnaeFoco: { codigo: cnaeCodigo, descricao: cnaeDesc }, totaisCompletos: !!(TB && TB.completo), totaisLidos: TB ? TB.lidos + '/' + TB.vendedores : 'sem dado' };
}

// 4C. Coleta de PDVs em Risco (Última Chance / Alerta Preventivo) — reaproveita o mesmo
// critério de "inativo +30 dias" já usado na abertura, só reclassificado pela quinzena do mês.
async function coletarAlertaRisco(repsValidationMap, dataHoje) {
  // Antes lia public/reps_data.json (estático, 13 dias desatualizado -- mesmo bug
  // achado em coletarAberturaVarejo em 23/09/2026). Deriva direto do repsValidationMap.
  const reps = Object.values(repsValidationMap).map(v => ({ codigo: v.rca, nome: v.nome, filial: v.filial }));
  const hojeDate = new Date(dataHoje + 'T12:00:00');

  const vjsValidos = reps.filter(r => {
    const fSigla = (r.filial || '').toUpperCase();
    const val = repsValidationMap[fSigla + '_' + r.codigo];
    return val && isCanalVarejo(val.canal);
  });

  // porGerente["SIGLA::gerente"][supNome] = [ {cliente, vendedor, rca, dataUltimaCompra, valorUltimaCompra, risco, sigla} ]
  // Chave composta (filial + gerente) evita colisão entre gerentes de filiais diferentes com o mesmo nome (ex: "Fábio" existe em TBL e em TPH).
  const porGerente = {};

  const BATCH = 30;
  for (let i = 0; i < vjsValidos.length; i += BATCH) {
    const lote = vjsValidos.slice(i, i + BATCH);
    await Promise.all(lote.map(async rca => {
      const fSigla = (rca.filial || '').toUpperCase();
      const filEntry = Object.entries(FILIAIS_MAP).find(([k, v]) => v.sigla === fSigla);
      if (!filEntry) return;
      const fKey = filEntry[0];
      const valInfo = repsValidationMap[fSigla + '_' + rca.codigo] || {};
      const gerente = valInfo.gerente || FILIAIS_MAP[fKey].gerente;
      const chaveGerente = `${fSigla}::${gerente}`;
      const supNome = valInfo.supNome || 'SUPERVISÃO GERAL';

      try {
        const url = `${CEVEN_BASE}/api/rca/roteiro-hoje?filial=${fKey}&id=${rca.codigo}`;
        // BASE UNICA PRIMEIRO, depois CEVEN com 3 tentativas (13/10/2026 07:45: axios cru de 6 s dava timeout no pico e 8 das 11 filiais saiam 'sem dados')
        const clients = (await safeGet(url, 3, 20000)) || [];

        let rotaOficial = clients.filter(c => c.id >= 1083000 && c.id < 1085000);
        if (rotaOficial.length === 0) {
          const seen = new Set();
          const sorted = [...clients].sort((a, b) => b.id - a.id);
          rotaOficial = [];
          sorted.forEach(c => {
            if (!seen.has(c.id_cliente)) {
              seen.add(c.id_cliente);
              rotaOficial.push(c);
            }
          });
          rotaOficial.reverse();
        }
        // Antes pulava vendedores com rota < 5 hoje (mesmo pedido de "dados completos" de 23/09/2026).

        rotaOficial.forEach(c => {
          const risco = classificarRisco(c.data_ultima_compra, hojeDate);
          if (!risco) return;
          if (!porGerente[chaveGerente]) porGerente[chaveGerente] = {};
          if (!porGerente[chaveGerente][supNome]) porGerente[chaveGerente][supNome] = [];
          porGerente[chaveGerente][supNome].push({
            cliente: c.nome_cliente,
            vendedor: cleanName(rca.nome),
            rca: rca.codigo,
            sigla: fSigla,
            dataUltimaCompra: c.data_ultima_compra,
            valorUltimaCompra: parseFloat(c.valor_ultima_compra || 0),
            risco
          });
        });
      } catch (e) { FALHAS_COLETA++; }
    }));
  }

  return porGerente;
}

// Mensagem GERAL (só Vitório) — visão consolidada de todas as filiais
function formatarAlertaRiscoGeral(porGerente, horaLabel) {
  let totalVermelho = 0, totalAmarelo = 0;
  const porFilial = {};

  Object.values(porGerente).forEach(supMap => {
    Object.values(supMap).forEach(itens => {
      itens.forEach(it => {
        if (it.risco === 'vermelho') totalVermelho++; else totalAmarelo++;
        if (!porFilial[it.sigla]) porFilial[it.sigla] = { vermelho: 0, amarelo: 0 };
        if (it.risco === 'vermelho') porFilial[it.sigla].vermelho++; else porFilial[it.sigla].amarelo++;
      });
    });
  });

  const quinzena = new Date().getDate() <= 15 ? '1ª quinzena' : '2ª quinzena';

  let m = `🚨 *ALERTA DE PDVs EM RISCO — ${horaLabel}*\n`;
  m += `📅 ${new Date().toLocaleDateString('pt-BR')} • ${quinzena} do mês\n`;
  m += `🏢 *Grupo Triunfante — 11 Filiais*\n`;
  m += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  m += `🔴 *Última Chance do Mês:* ${totalVermelho} PDVs (2ª quinzena, +30d sem compra — não tem mais visita este mês)\n`;
  m += `🟡 *Alerta Preventivo:* ${totalAmarelo} PDVs (1ª quinzena, +30d sem compra — ainda tem a 2ª visita do mês)\n\n`;
  m += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  m += `📊 *POR FILIAL:*\n\n`;

  const filiaisOrd = Object.entries(porFilial).sort((a, b) => (b[1].vermelho + b[1].amarelo) - (a[1].vermelho + a[1].amarelo));
  filiaisOrd.forEach(([sigla, c]) => {
    m += `📍 *${sigla}:* 🔴 ${c.vermelho} • 🟡 ${c.amarelo}\n`;
  });

  return m.trim();
}

// Mensagem por GERENTE — aberta por supervisor que responde a ele
function formatarAlertaRiscoGerente(gerente, sigla, supervisoresMap, horaLabel) {
  let totalVermelho = 0, totalAmarelo = 0;
  Object.values(supervisoresMap).forEach(lista => lista.forEach(it => it.risco === 'vermelho' ? totalVermelho++ : totalAmarelo++));

  let m = `🚨 *PDVs EM RISCO — ${horaLabel}*\n`;
  m += `📍 *${sigla} — ${gerente.toUpperCase()}* • ${new Date().toLocaleDateString('pt-BR')}\n`;
  m += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  m += `🔴 Última Chance: ${totalVermelho}  •  🟡 Preventivo: ${totalAmarelo}\n\n`;

  const MAX_POR_SUPERVISOR = 5;
  Object.entries(supervisoresMap).forEach(([supNome, itens]) => {
    const ordenados = itens.sort((a, b) => b.valorUltimaCompra - a.valorUltimaCompra);
    m += `👤 *${rotuloSupervisaoFalsa(supNome) || supNome}* (${itens.length} em risco)\n`;
    ordenados.slice(0, MAX_POR_SUPERVISOR).forEach(it => {
      const emoji = it.risco === 'vermelho' ? '🔴' : '🟡';
      const dataFmt = it.dataUltimaCompra
        ? new Date(it.dataUltimaCompra).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
        : 'nunca';
      m += `  ${emoji} ${it.cliente} (${it.rca}) — ${dataFmt}\n`;
    });
    if (ordenados.length > MAX_POR_SUPERVISOR) {
      m += `  _+${ordenados.length - MAX_POR_SUPERVISOR} outros_\n`;
    }
    m += `\n`;
  });

  return m.trim();
}

// 5. Formatar Relatório de Vendas (Consolidado e Gerentes)
function formatarRelatoriosVendas(filialVendas, horaLabel) {
  // 20/10/2026 (Vitorio: "dinovo eu ia passar vergonha? mandando informacao incompleta?"): grupo SEM nenhum dado (ex.: 'TPH — VAGNER / FÁBIO', RCAs novos do CEVEN
  // ainda sem grupo na Gestao de Equipe) saia como linha toda zerada no consolidado. Grupo sem vendedor, rota, pedido, devolucao, corte e bloqueio nao entra no ranking.
  const ranking = Object.values(filialVendas).filter(f => (f.fatTotalDigitado || 0) || (f.pedidosTotal || 0) || (f.visitasProg || 0) || (f.vjTotal || 0) || (f.devolucoesValor || 0) || (f.cortesValor || 0) || (f.bloqueadosValor || 0)).map(f => {
    const fat = f.fatTotalDigitado || 0;
    const ped = f.pedidosTotal || 0;
    const vis = f.visitasReal || 0;
    const rot = f.visitasProg || 0;
    const efici = rot > 0 ? ((vis / rot) * 100).toFixed(1).replace('.', ',') : '0,0';
    const efica = rot > 0 ? ((ped / rot) * 100).toFixed(1).replace('.', ',') : '0,0';

    const pctCom = f.vjTotal > 0 ? Math.round((f.vjCom / f.vjTotal) * 100) : 0;
    const pctSem = f.vjTotal > 0 ? Math.round((f.vjSem / f.vjTotal) * 100) : 0;

    return {
      sigla: f.sigla,
      chave: f.chave || f.sigla,
      gerente: f.gerente,
      fat,
      ped,
      vis,
      rot,
      efici,
      efica,
      vjTotal: f.vjTotal,
      vjCom: f.vjCom,
      vjSem: f.vjSem,
      inativosRota: f.inativosRota || 0,
      inativosRecuperados: f.inativosRecuperados || 0,
      recorrenciaPositivados: f.recorrenciaPositivados || 0,
      cortesValor: f.cortesValor || 0,
      cortesQtd: f.cortesQtd || 0,
      bloqueadosValor: f.bloqueadosValor || 0,
      bloqueadosQtd: f.bloqueadosQtd || 0,
      itensCortados: f.itensCortados || [],
      devolucoesValor: f.devolucoesValor || 0, devFaltam: f.devFaltam || 0,
      pctCom,
      pctSem,
      supervisores: f.supervisores
    };
  });

  ranking.sort((a, b) => b.fat - a.fat);

  // Totais Gerais
  let totFat = 0, totPed = 0, totVis = 0, totRot = 0;
  let totVj = 0, totVjCom = 0, totVjSem = 0;
  let totInatRota = 0, totInatRec = 0, totRec = 0;
  let totCortes = 0, totCortesQtd = 0, totBloq = 0, totBloqQtd = 0, totDev = 0, totDevFaltam = 0;
  ranking.forEach(r => {
    totFat += r.fat;
    totPed += r.ped;
    totVis += r.vis;
    totRot += r.rot;
    totVj += r.vjTotal;
    totVjCom += r.vjCom;
    totVjSem += r.vjSem;
    totInatRota += r.inativosRota;
    totInatRec += r.inativosRecuperados;
    totRec += r.recorrenciaPositivados;
    totCortes += r.cortesValor;
    totCortesQtd += r.cortesQtd;
    totBloq += r.bloqueadosValor;
    totBloqQtd += r.bloqueadosQtd;
    totDev += r.devolucoesValor; totDevFaltam += r.devFaltam || 0;
  });
  Object.values(filialVendas).forEach(f => { totDev += f.devMacroSemGerente || 0; totFat += f.digMacroSemGerente || 0; totPed += f.pedMacroSemGerente || 0; });

  const pctGeralCom = totVj > 0 ? ((totVjCom / totVj) * 100).toFixed(1).replace('.', ',') : '0,0';
  const pctGeralSem = totVj > 0 ? ((totVjSem / totVj) * 100).toFixed(1).replace('.', ',') : '0,0';
  const eficiGeral = totRot > 0 ? ((totVis / totRot) * 100).toFixed(2).replace('.', ',') : '0,00';

  // Texto Consolidado da Diretoria
  const isFechamento = (horaLabel === '18:30');

  let msgConsolidado = '';
  if (isFechamento) {
    const blocosRanking = ranking.map((r, idx) => {
      let prefix = '🏢 ';
      if (idx === 0) prefix = '🥇 ';
      else if (idx === 1) prefix = '🥈 ';
      else if (idx === 2) prefix = '🥉 ';
      let b = `${prefix}*${idx + 1}. FILIAL ${r.sigla} — ${r.gerente.toUpperCase()}*\n`;
      b += `💰 Digitado Hoje: R$ ${fmtMoeda(r.fat)} • 📦 ${r.ped} pedidos\n`;
      let conquistas = [`🟢 Inativos Reativados: ${r.inativosRecuperados} PDVs`];
      if (r.recorrenciaPositivados > 0) conquistas.push(`🔄 Recorrência: ${r.recorrenciaPositivados} PDVs`);
      b += conquistas.join(' • ') + '\n';
      b += `✂️ Cortes: R$ ${fmtMoeda(r.cortesValor)} (${r.cortesQtd} ped) • 🔒 Bloqueados: R$ ${fmtMoeda(r.bloqueadosValor)} (${r.bloqueadosQtd} ped)\n`;
      b += `🚛 Devoluções Entradas Hoje: ${r.devFaltam ? 'aguardando a base (' + r.devFaltam + ' vendedor(es) sem a lista)' : 'R$ ' + fmtMoeda(r.devolucoesValor)}`;
      return b;
    });

    msgConsolidado = [
      `🏆 *BOLETIM DE FECHAMENTO OFICIAL DO DIA — 18:30*`,
      `📅 ${new Date().toLocaleDateString('pt-BR')} • Grupo Triunfante (11 Filiais)`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `📌 *RESULTADO FINANCEIRO DO DIA:*`,
      `💰 *Total Digitado Hoje:* R$ ${fmtMoeda(totFat)}` + (FONTE_DIGITADO ? '\n' + FONTE_DIGITADO : ''),
      `📦 *Total de Pedidos Colocados:* ${totPed.toLocaleString('pt-BR')} pedidos`,
      ``,
      `🟢 *CONQUISTAS E RECUPERAÇÃO DE BASE HOJE:*`,
      `🟢 *Inativos Reativados (+30d):* ${totInatRec.toLocaleString('pt-BR')} PDVs recuperados`,
      `🔄 *Positivados com TAG Recorrência:* ${totRec.toLocaleString('pt-BR')} PDVs`,
      ``,
      `🚨 *PERDAS E ATENÇÃO OPERACIONAL HOJE:*`,
      `✂️ *Cortes nos Pedidos de Hoje:* R$ ${fmtMoeda(totCortes)} (${totCortesQtd} pedidos afetados)`,
      `🔒 *Pedidos Bloqueados Hoje:* R$ ${fmtMoeda(totBloq)} (${totBloqQtd} pedidos retidos)`,
      `🚛 *Devoluções Entradas Hoje:* ${totDevFaltam ? "aguardando a base (" + totDevFaltam + " vendedor(es) sem a lista)" : "R$ " + fmtMoeda(totDev)}`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🏆 *RANKING FINAL DE FECHAMENTO (11 FILIAIS):*`,
      ``,
      blocosRanking.join('\n\n')
    ].join('\n');
  } else {
    const blocosRanking = ranking.map((r, idx) => {
      let prefix = '🏢 ';
      if (idx === 0) prefix = '🥇 ';
      else if (idx === 1) prefix = '🥈 ';
      else if (idx === 2) prefix = '🥉 ';
      let b = `${prefix}*${idx + 1}. FILIAL ${r.sigla} — ${r.gerente.toUpperCase()}*\n`;
      b += `💰 Total Digitado: R$ ${fmtMoeda(r.fat)} • 📦 Pedidos: ${r.ped}\n`;
      b += `📍 Visitas Varejo: ${r.vis} de ${r.rot} (${r.efici}%) • Eficácia: ${r.efica}%\n`;
      b += `👥 Varejo com Pedido: ${r.vjCom} de ${r.vjTotal} (${r.pctCom}%) | 🚨 Varejo SEM PEDIDO: *${r.vjSem} (${r.pctSem}%)*\n`;
      b += `✂️ Cortes: R$ ${fmtMoeda(r.cortesValor)} (${r.cortesQtd} ped) • 🔒 Bloqueados: R$ ${fmtMoeda(r.bloqueadosValor)} (${r.bloqueadosQtd} ped)\n`;
      b += `🚛 Devoluções Entradas Hoje: ${r.devFaltam ? 'aguardando a base (' + r.devFaltam + ' vendedor(es) sem a lista)' : 'R$ ' + fmtMoeda(r.devolucoesValor)}`;
      return b;
    });

    msgConsolidado = [
      `📊 *RELATÓRIO OFICIAL CONSOLIDADO — ${horaLabel}*`,
      `📅 ${new Date().toLocaleDateString('pt-BR')}`,
      `🏢 *Grupo Triunfante — 11 Filiais*`,
      `⚡ Conciliado 100% com o Clube da Venda — Foco Exclusivo Varejo (VJ)`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      ``,
      `📌 *RESULTADO GERAL DA COMPANHIA:*`,
      `💰 *Total Digitado:* R$ ${fmtMoeda(totFat)}`,
      `📦 *Total de Pedidos:* ${totPed.toLocaleString('pt-BR')} pedidos`,
      `📍 *Visitas Realizadas:* ${totVis.toLocaleString('pt-BR')} de ${totRot.toLocaleString('pt-BR')} (${eficiGeral}%)`,
      ``,
      `🎯 *FORÇA DE VENDAS VAREJO:*`,
      `👥 *Total Varejo em Campo:* ${totVj} vendedores`,
      `✅ *Positivados no Dia:* ${totVjCom} vendedores (${pctGeralCom}%)`,
      `🚨 *Varejo Zerados (${horaLabel}):* *${totVjSem} vendedores (${pctGeralSem}%)*`,
      ``,
      `🚨 *PERDAS E ATENÇÃO OPERACIONAL HOJE:*`,
      `✂️ *Cortes nos Pedidos de Hoje:* R$ ${fmtMoeda(totCortes)} (${totCortesQtd} pedidos afetados)`,
      `🔒 *Pedidos Bloqueados Hoje:* R$ ${fmtMoeda(totBloq)} (${totBloqQtd} pedidos retidos)`,
      `🚛 *Devoluções Entradas Hoje:* ${totDevFaltam ? "aguardando a base (" + totDevFaltam + " vendedor(es) sem a lista)" : "R$ " + fmtMoeda(totDev)}`,
      ``,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `📊 *DESEMPENHO POR FILIAL (RANKING DE VENDAS)*`,
      ``,
      blocosRanking.join('\n\n')
    ].join('\n');
  }

  // Mensagens individuais por filial para os gerentes
  const mensagensGerentes = {};
  ranking.forEach(r => {
    let m = isFechamento ? `🏢 *BOLETIM DE FECHAMENTO OFICIAL — 18:30*\n` : `🏢 *RELATÓRIO OPERACIONAL — ${horaLabel}*\n`;
    m += `📅 ${new Date().toLocaleDateString('pt-BR')}\n`;
    m += `📍 *FILIAL ${r.sigla} — ${r.gerente.toUpperCase()}*\n`;
    m += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    m += `💰 *Total Digitado Hoje:* R$ ${fmtMoeda(r.fat)}\n` + (FONTE_DIGITADO ? FONTE_DIGITADO + '\n' : '');
    m += `📦 *Pedidos Colocados:* ${r.ped} pedidos\n`;
    m += `📍 *Visitas Realizadas:* ${r.vis} de ${r.rot} (${r.efici}%)\n`;
    m += `👥 *Vendedores Varejo com Pedido:* ${r.vjCom} de ${r.vjTotal} (${r.pctCom}%)\n`;
    m += `✂️ *Cortes nos Pedidos de Hoje:* R$ ${fmtMoeda(r.cortesValor)} (${r.cortesQtd} pedidos afetados)\n`;
    m += `🔒 *Pedidos Bloqueados Hoje:* R$ ${fmtMoeda(r.bloqueadosValor)} (${r.bloqueadosQtd} pedidos retidos)\n`;
    m += `🚛 *Devoluções Entradas Hoje:* ${r.devFaltam ? 'aguardando a base (' + r.devFaltam + ' vendedor(es) sem a lista)' : 'R$ ' + fmtMoeda(r.devolucoesValor)}\n`;

    // Se houver cortes na filial, detalhar os primeiros para ação rápida do gerente
    if (r.itensCortados && r.itensCortados.length > 0) {
      m += `\n⚠️ *DETALHE DOS CORTES DE HOJE:*\n`;
      r.itensCortados.slice(0, 4).forEach(c => {
        const itemDestaque = c.itens?.[0]?.descricao || 'SKU em falta';
        m += `  ▫️ Cód. ${c.rca} • ${c.vendedor}: -R$ ${fmtMoeda(c.valorCorte)} em ${c.cliente} (${itemDestaque})\n`;
      });
      if (r.itensCortados.length > 4) {
        m += `  ▫️ _... e mais ${r.itensCortados.length - 4} pedidos com corte._\n`;
      }
    }

    if (isFechamento) {
      if (r.inativosRota > 0) {
        m += `🟢 *Recuperação de Inativos (+30d):* ${r.inativosRecuperados} de ${r.inativosRota} PDVs reativados hoje\n`;
      }
      m += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
      m += `🏁 *FECHAMENTO DAS OPERAÇÕES DO DIA CONCLUÍDO.*\n`;
    } else {
      m += `\n🚨 *Varejo Zerados (${horaLabel}):* ${r.vjSem} (${r.pctSem}%)\n\n`;
      m += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;

      const supsComZerados = Object.entries(r.supervisores).filter(([k, v]) => v.vjSem > 0);
      if (supsComZerados.length > 0) {
        m += `🚨 *VENDEDORES DE VAREJO ZERADOS NO HORÁRIO (${horaLabel}):*\n`;
        m += `_(Visitas realizadas sem conversão de pedido)_\n\n`;
        supsComZerados.forEach(([supNome, s]) => {
          m += `👤 *${rotuloSupervisaoFalsa(supNome) || ('Supervisor: ' + supNome)}* (${s.vjSem} zerados)\n`;
          s.zeradosVj.forEach(z => {
            m += `  ▫️ Cód. ${z.rca} • ${z.nome}: *${z.visReal} visitas feitas* (de ${z.prog} na rota) • R$ 0\n`;
          });
          m += `\n`;
        });
      } else {
        m += `✅ *PARABÉNS! 100% DOS VENDEDORES DE VAREJO POSITIVADOS HOJE!*\n\n`;
      }
    }

    mensagensGerentes[r.chave] = m.trim();
  });

  return { msgConsolidado, mensagensGerentes };
}

// Validador Oficial de Calendário Operacional (Fins de Semana, Feriados e Exceções Esporádicas)
function verificarPermissaoCalendario(dataIso, diretrizes = null, args = {}) {
  const dataHoje = dataIso || R.hojeSP();
  const diaSemana = R.relogioSP().dow; // 0 = Domingo, 6 = Sábado
  const isFimDeSemana = (diaSemana === 0 || diaSemana === 6);

  if (!diretrizes) {
    try {
      const cfgPath = path.join(__dirname, '../config/diretrizes_operacionais.json');
      if (fs.existsSync(cfgPath)) diretrizes = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch {}
    diretrizes = diretrizes || {};
  }

  const esporadicos = diretrizes.esporadicos || {};
  const calendario = diretrizes.calendario || {};
  const feriados = calendario.feriados_nacionais_2026 || [
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21',
    '2026-05-01', '2026-06-04', '2026-09-07', '2026-10-12', '2026-11-02',
    '2026-11-15', '2026-11-20', '2026-12-25'
  ];
  const isFeriado = feriados.includes(dataHoje);

  // 1. Sobrescrita manual via linha de comando
  if (args['force-weekend'] || args['esporadico'] || process.env.FORCE_WEEKEND === '1') {
    return { permitido: true, motivo: 'Sobrescrita manual ativa (--force-weekend / --esporadico).' };
  }

  // 2. Liberação explícita configurada no bloco "esporadicos" do diretrizes_operacionais.json
  if (Array.isArray(esporadicos.datas_autorizadas) && esporadicos.datas_autorizadas.includes(dataHoje)) {
    return { permitido: true, motivo: `Data [${dataHoje}] expressamente autorizada em 'esporadicos.datas_autorizadas'.` };
  }
  if (isFimDeSemana && esporadicos.permitir_fim_de_semana === true) {
    return { permitido: true, motivo: `Fim de semana liberado em 'esporadicos.permitir_fim_de_semana'.` };
  }
  if (isFeriado && esporadicos.permitir_feriados === true) {
    return { permitido: true, motivo: `Feriado liberado em 'esporadicos.permitir_feriados'.` };
  }

  // 3. Bloqueio padrão para Fim de Semana
  if (isFimDeSemana) {
    const nomeDia = diaSemana === 0 ? 'DOMINGO' : 'SÁBADO';
    return {
      permitido: false,
      motivo: `Hoje é ${nomeDia} (${dataHoje}). Disparos de WhatsApp são PROIBIDOS aos finais de semana por padrão (sem autorização em 'esporadicos').`
    };
  }

  // 4. Bloqueio padrão para Feriados Nacionais
  if (isFeriado) {
    return {
      permitido: false,
      motivo: `Hoje é FERIADO NACIONAL (${dataHoje}). Disparos de WhatsApp são PROIBIDOS em feriados por padrão (sem autorização em 'esporadicos').`
    };
  }

  return { permitido: true, motivo: 'Dia útil regular de operação comercial.' };
}

// 6. Envio Resiliente via WhatsApp (com retry automático e trava final de calendário)
// Conta envios que falharam de verdade (servico fora do ar, numero invalido...). Bloqueio de calendario nao conta.
let FALHAS_ENVIO = 0;
let CICLO_ATUAL = '';
// REGISTRO NO PAINEL (Vitorio, 25/10/2026: "pq tambem nao chega no conversas uai?"): cada envio/falha aparece em /contatos -> Conversas.
// Timeout curto e erro ignorado: o registro NUNCA atrasa nem derruba o envio.
async function registrarNoPainel(numero, texto, ok) {
  if (!EVO_KEY) return;
  try { await fetch((process.env.SITE_CFTV || 'https://ceven-cftv-matrix.pages.dev') + '/api/whatsapp/registro', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Evo-Key': EVO_KEY }, body: JSON.stringify({ celular: numero, texto, ok, ciclo: CICLO_ATUAL }), signal: AbortSignal.timeout(5000) }); } catch (e) { /* so registro */ }
}

async function enviarWhatsapp(numero, texto, tentativas = 3) {
  // Trava de Segurança Final no Envio (Double-check)
  const perm = verificarPermissaoCalendario();
  if (!perm.permitido) {
    console.warn(`  🛑 [ENVIO BLOQUEADO] Para ${numero}: ${perm.motivo}`);
    return { sucesso: false, erro: perm.motivo, bloqueadoCalendario: true };
  }

  for (let i = 1; i <= tentativas; i++) {
    try {
      const cfg = { url: EVO_URL, key: EVO_KEY, instancia: EVO_INSTANCE };
      const res = await R.enviarTexto(cfg, numero, texto);
      if (!res.ok) throw new Error(res.erro || ('Evolution respondeu HTTP ' + res.status));
      await registrarNoPainel(numero, texto, true);
      return { sucesso: true, id: res.resposta?.key?.id || 'OK' };
    } catch (err) {
      console.warn(`  ⚠️ Tentativa ${i} falhou para ${numero}: ${err.message}`);
      if (i === tentativas) { FALHAS_ENVIO++; await registrarNoPainel(numero, texto, false); return { sucesso: false, erro: err.message }; }
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

// 7. Ponto de Entrada Principal
async function main() {
  const args = {};
  process.argv.forEach((val, idx) => {
    if (val.startsWith('--')) {
      const parts = val.slice(2).split('=');
      args[parts[0]] = parts[1] || process.argv[idx + 1];
    }
  });

  const acao = args.acao || 'completo';
  const destino = args.destino || 'dry_run';
  process.env.CEVEN_DESTINO_ATUAL = destino;
  const hora = args.hora || '11:00';
  CICLO_ATUAL = hora;
  const dataHoje = args.data || R.hojeSP();

  const diretrizes = carregarDiretrizesOperacionais(args);

  // VALIDAÇÃO RIGOROSA DE CALENDÁRIO (FINS DE SEMANA, FERIADOS E ESPORÁDICOS)
  // dry_run NUNCA manda mensagem real (só monta/loga a prévia) — pode rodar todo dia,
  // inclusive fim de semana/feriado, sem passar pela trava de calendário. Isso mantém o
  // cache/aquecimento (ciclo 04:00) útil mesmo em dias sem operação comercial, já que pode
  // haver faturamento em sábado/domingo e o objetivo do 04:00 não é disparar, é aquecer dado.
  if (destino !== 'dry_run') {
    const permissao = verificarPermissaoCalendario(dataHoje, diretrizes, args);
    if (!permissao.permitido) {
      console.log(`\n🛑 [DISPARO BLOQUEADO POR CALENDÁRIO OPERACIONAL]`);
      console.log(`📅 Data: ${dataHoje} | Ciclo: ${hora}`);
      console.log(`⛔ Motivo: ${permissao.motivo}`);
      console.log(`💡 Para autorizar um disparo extraordinário, adicione '${dataHoje}' no campo 'esporadicos.datas_autorizadas' em config/diretrizes_operacionais.json ou passe --force-weekend.\n`);
      return;
    }
  }

  console.log(`\n==================================================`);
  console.log(`🚀 CEVEN UNIFIED ENGINE v4.0`);
  console.log(`📅 Data: ${dataHoje} | Hora: ${hora} | Ação: ${acao} | Destino: ${destino}`);
  console.log(`==================================================\n`);

  if (diretrizes.controles_dia?.silenciar_ciclos?.includes(hora)) {
    console.log(`⏸️ Ciclo [${hora}] está marcado em 'silenciar_ciclos' nas diretrizes operacionais. Execução abortada sem envio.`);
    return;
  }

  // Trava de idempotência: evita disparo duplicado se o cron agendado atrasar/pular
  // e um gatilho de segurança (ou reexecução manual) rodar o MESMO ciclo no MESMO dia.
  // Vale pra qualquer destino que realmente manda mensagem (vitorio ou todos) —
  // dry_run (só preview/log) nunca marca nada e nunca é bloqueado.
  const DIRETRIZES_PATH = path.join(__dirname, '../config/diretrizes_operacionais.json');
  function marcarCicloDisparado() {
    if (destino === 'dry_run') return;
    try {
      const cfg = JSON.parse(fs.readFileSync(DIRETRIZES_PATH, 'utf8'));
      if (!cfg.controles_dia) cfg.controles_dia = {};
      if (!cfg.controles_dia.ultimo_disparo_por_ciclo) cfg.controles_dia.ultimo_disparo_por_ciclo = {};
      cfg.controles_dia.ultimo_disparo_por_ciclo[hora] = dataHoje;
      fs.writeFileSync(DIRETRIZES_PATH, JSON.stringify(cfg, null, 2), 'utf8');
    } catch (e) {
      console.warn(`⚠️ Não consegui marcar o ciclo [${hora}] como disparado: ${e.message}`);
    }
  }
  if (destino === 'vitorio' || destino === 'todos') {
    const jaDisparado = diretrizes.controles_dia?.ultimo_disparo_por_ciclo?.[hora];
    if (jaDisparado === dataHoje) {
      console.log(`⏸️ Ciclo [${hora}] já foi disparado hoje (${dataHoje}) — abortando pra evitar duplicidade. Se precisar reenviar de propósito, apague a marca em controles_dia.ultimo_disparo_por_ciclo antes de rodar de novo.`);
      return;
    }
  }

  const gerentes = carregarGerentesComCorrecoes();
  const repsMap = carregarValidacaoVendedores();
  console.log(`📡 Enriquecendo canal real (area_atuacao) de ${Object.keys(repsMap).length} contas...`);
  await enriquecerCanalReal(repsMap);
  aplicarMostraDisparos(repsMap);

  const CACHE_ABERTURA = path.join(__dirname, 'dados_abertura_matinal.json');

  // -1) Aquecimento Matinal (04:00 BRT): Coleta pesada noturna de todas as rotas
  if (acao === 'aquecimento_matinal') {
    console.log(`🌅 Executando AQUECIMENTO MATINAL (04:00 BRT)...`);
    console.log(`⚙️ Diretrizes ativas: CNAE ${diretrizes.cnae_foco.codigo} (${diretrizes.cnae_foco.descricao}) | ${diretrizes.produtos_foco.length} produtos em foco.`);
    const abertura = await coletarAberturaVarejo(repsMap, diretrizes);
    const payload = {
      data: dataHoje,
      geradoEm: new Date().toISOString(),
      diretrizesUsadas: {
        cnae: diretrizes.cnae_foco,
        produtos: diretrizes.produtos_foco
      },
      abertura
    };
    fs.writeFileSync(CACHE_ABERTURA, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`💾 Cache de abertura matinal salvo com sucesso em: ${CACHE_ABERTURA}`);
    console.log(`✅ Aquecimento noturno finalizado. Às 07:00 o disparo será instantâneo (< 10s)!`);
    marcarCicloDisparado();
    return;
  }

  let token = null;
  try {
    token = await getAdminToken();
    console.log(`🔑 Sessão CEVEN Admin autenticada com sucesso.`);
  } catch (e) {
    console.warn(`⚠️ Erro ao autenticar no CEVEN Admin: ${e.message}`);
    // 26/10/2026: o 14:30 ABORTOU porque o login de admin deu timeout do GitHub. Todos os dados do motor vem da BASE UNICA (site), nao do CEVEN: segue sem o login.
    console.warn('⚠️ Sem login de administrador no CEVEN: seguindo so com a base unica (o motor nao depende do CEVEN).');
  }

  // 0) Abertura Matinal (07:00)
  if (acao === 'abertura') {
    let abertura = null;
    if (fs.existsSync(CACHE_ABERTURA)) {
      try {
        const cache = JSON.parse(fs.readFileSync(CACHE_ABERTURA, 'utf8'));
        const cnaeCacheado = cache.diretrizesUsadas?.cnae?.codigo;
        const cnaeAtual = diretrizes?.cnae_foco?.codigo;
        if (cache.data === dataHoje && cache.abertura?.textoAbertura && cnaeCacheado === cnaeAtual && filiaisSemDadosAbertura(cache.abertura).length === 0) {
          console.log(`⚡ Usando dados pré-processados do Aquecimento Matinal (${cache.geradoEm}). Disparo instantâneo!`);
          abertura = cache.abertura;
        } else if (cache.data !== dataHoje) {
          console.log(`⚠️ Cache existente é de outra data (${cache.data}). Coletando dados ao vivo...`);
        } else {
          console.log(`⚠️ Cache é da mesma data mas o CNAE do dia mudou (cache=${cnaeCacheado}, atual=${cnaeAtual}). Coletando dados ao vivo...`);
        }
      } catch (e) {
        console.warn(`⚠️ Erro ao ler cache matinal: ${e.message}. Coletando dados ao vivo...`);
      }
    }

    if (!abertura) {
      console.log(`🔄 Coletando dados de abertura matinal ao vivo...`);
      abertura = await coletarAberturaVarejo(repsMap, diretrizes);
    }
    console.log(`✅ Dados de Abertura Matinal apurados com sucesso para 11 filiais.`);

    if (destino === 'vitorio' || destino === 'todos') {
      console.log(`🚀 Enviando Abertura Matinal para Vitório Neto (${WHATSAPP_VITORIO.join(', ')})...`);
      const telefones = Array.isArray(WHATSAPP_VITORIO) ? WHATSAPP_VITORIO : [WHATSAPP_VITORIO];
      for (const tel of telefones) {
        const r = await enviarWhatsapp(tel, abertura.textoAbertura);
        console.log(`  Abertura Matinal (${tel}) — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
      }
    } else {
      console.log(`\n--- PREVIEW ABERTURA MATINAL ---`);
      console.log(abertura.textoAbertura);
    }

    // Alerta de Risco (PDVs Última Chance/Preventivo) — coletado ANTES do loop de
    // gerentes pra poder juntar os dois blocos (abertura + risco) numa mensagem só
    // e num arquivo só por gerente. Pedido do Vitório em 23/09/2026: "não era pra
    // excluir um e ficar outro... era pra ter os dois".
    let porGerenteRisco = {};
    let geralRisco = '';
    {
      console.log(`📋 Coletando Alerta de Risco (07:45)...`);
      porGerenteRisco = await ateCompletar('Alerta de Risco', async () => { await recarregaBaseDoDia('alerta de risco'); return coletarAlertaRisco(repsMap, dataHoje); });
      geralRisco = formatarAlertaRiscoGeral(porGerenteRisco, '07:45');
    }

    const outDirRevisao = path.join(__dirname, '../OPERACAO_WHATSAPP/relatorios_por_horario/07_45');
    fs.mkdirSync(outDirRevisao, { recursive: true });
    if (abertura?.textoAbertura) {
      fs.writeFileSync(path.join(outDirRevisao, '07_45__VITORIO.md'), abertura.textoAbertura, 'utf8');
    }
    if (geralRisco) {
      fs.writeFileSync(path.join(outDirRevisao, '07_45__ALERTA_RISCO_GERAL.md'), geralRisco, 'utf8');
    }

    // Abertura + Alerta de Risco individual por gerente (bloco da própria filial de
    // cada um) — ordem de GERENTES_MAP respeita a regra de deixar TCA/TCG/MCD por
    // último (fuso horário).
    if (destino === 'todos' || destino === 'dry_run') {
      console.log(`🚀 Montando Abertura + Alerta de Risco individual para ${gerentes.length} gerentes...`);
      for (const g of gerentes) {
        const chaves = Object.keys(abertura.dadosAbertura || {});
        // Match exato (funciona pra MCD/TPH, que já são separados por sub-gerente).
        let chave = chaves.find(k => {
          const [sigla, gerenteNome] = k.split('::');
          return sigla === g.filial && gerenteNome.toUpperCase() === g.gerente.toUpperCase();
        });
        // Fallback por sigla (TPA não é separado por sub-gerente ainda -- Radke e
        // Leandro recebem o mesmo bloco combinado da filial até isso ser corrigido).
        if (!chave) chave = chaves.find(k => k.split('::')[0] === g.filial);
        const f = chave ? abertura.dadosAbertura[chave] : null;
        if (!f) {
          console.log(`  ⚠️ Sem dados de abertura pra ${g.filial} — ${g.gerente}, pulando.`);
          continue;
        }
        const pInat = f.visitas > 0 ? ((f.inativos / f.visitas) * 100).toFixed(1).replace('.', ',') : '0,0';
        const pRec = f.visitas > 0 ? ((f.rec / f.visitas) * 100).toFixed(1).replace('.', ',') : '0,0';
        const mediaVend = f.vjsRota > 0 && f.visProg != null ? (f.visProg / f.vjsRota).toFixed(1).replace('.', ',') : 'sem dado';
        let msgGerente = `🌅 *ABERTURA MATINAL — ${g.filial} (07:45)*\n`;
        msgGerente += `📅 ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}\n`;
        msgGerente += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
        msgGerente += `👥 Vendedores: ${f.vjsRota == null ? 'sem dado' : f.vjsRota} • Visitas: ${f.visProg == null ? 'sem dado' : f.visProg} (média ${mediaVend}/vendedor)\n`;
        msgGerente += `Sem compra +30d: ${f.inativos} (${pInat}%) • Recorrência: ${f.rec} (${pRec}%)\n`;

        // Junta o bloco de Alerta de Risco desse gerente, se houver (match exato,
        // depois fallback por sigla, igual acima).
        const chaveRisco = Object.keys(porGerenteRisco).find(k => {
          const [sigla, gerenteNome] = k.split('::');
          return sigla === g.filial && gerenteNome.toUpperCase() === g.gerente.toUpperCase();
        }) || Object.keys(porGerenteRisco).find(k => k.split('::')[0] === g.filial);
        if (chaveRisco) {
          const [siglaRisco, gerenteRisco] = chaveRisco.split('::');
          msgGerente += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
          msgGerente += formatarAlertaRiscoGerente(gerenteRisco, siglaRisco, porGerenteRisco[chaveRisco], '07:45');
        }

        const fname = `07_45__GERENTE_${g.filial}_${g.gerente.replace(/[^a-zA-Z0-9]+/g, '_')}.md`;
        fs.writeFileSync(path.join(outDirRevisao, fname), msgGerente, 'utf8');

        if (destino === 'todos') {
          const r = await enviarWhatsapp(g.whatsapp, msgGerente);
          console.log(`  Abertura+Risco (${g.filial} — ${g.gerente}, ${g.whatsapp}) — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
          await R.pausaEntreEnvios(30, 6, 22);   // antiban 09/11/2026: nunca 30 s fixo
        }
      }
    }
  }

  // A) Gestão de Campo (Compromissos & RETs)
  if (acao === 'gestao_campo' || acao === 'completo') {
    {   /* le a base (/api/tv-supervisores); nao precisa do login do CEVEN */
      const auditoria = await ateCompletar('Gestão de Campo', () => coletarAuditoriaCampo(token, dataHoje, repsMap));
      console.log(`✅ Auditoria de campo processada para 11 filiais.`);

      {
        let totSups = 0, totComp = 0, totRet = 0;
        const rankingFiliais = Object.values(auditoria).map(d => {
          totSups += d.totalSups;
          totComp += d.countComp;
          totRet += d.countRet;
          const pctComp = d.totalSups > 0 ? (d.countComp / d.totalSups) * 100 : 0;
          const pctRet = d.totalSups > 0 ? (d.countRet / d.totalSups) * 100 : 0;
          return {
            sigla: d.sigla,
            gerente: d.gerente,
            totalSups: d.totalSups,
            countComp: d.countComp,
            countRet: d.countRet,
            pctComp,
            pctRet
          };
        });

        // Ordenar por taxa de RET e Compromissos
        rankingFiliais.sort((a, b) => (b.pctRet + b.pctComp) - (a.pctRet + a.pctComp));

        const pctGeralComp = totSups > 0 ? ((totComp / totSups) * 100).toFixed(1).replace('.', ',') : '0,0';
        const pctGeralRet = totSups > 0 ? ((totRet / totSups) * 100).toFixed(1).replace('.', ',') : '0,0';

        const blocosRanking = rankingFiliais.map((f, idx) => {
          let prefix = '🏢 ';
          if (idx === 0) prefix = '🥇 ';
          else if (idx === 1) prefix = '🥈 ';
          else if (idx === 2) prefix = '🥉 ';
          return `${prefix}*${idx + 1}. FILIAL ${f.sigla} — ${f.gerente.toUpperCase()}*\n` +
                 `📝 Compromissos: *${f.countComp} de ${f.totalSups}* (${f.pctComp.toFixed(0)}%) • 🚗 Em Rota: *${f.countRet} de ${f.totalSups}* (${f.pctRet.toFixed(0)}%)`;
        });

        const semComp = totSups - totComp;
        const semRet = totSups - totRet;

        const resumoCampo = [
          `📋 *PAINEL EXECUTIVO — GESTÃO DE CAMPO (11 FILIAIS)*`,
          `📅 ${new Date().toLocaleDateString('pt-BR')} • ⏱️ Referência: ${hora}`,
          `🏢 *Grupo Triunfante*`,
          `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
          ``,
          `📌 *RESULTADO GERAL DA COMPANHIA:*`,
          `👥 *Supervisores em Campo:* ${totSups} supervisores`,
          `📝 *Compromissos Lançados:* ${totComp} de ${totSups} (${pctGeralComp}%)`,
          `🚗 *Em Rota (RET Ativo):* ${totRet} de ${totSups} (${pctGeralRet}%)`,
          ``,
          `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
          `📊 *DESEMPENHO POR FILIAL (RANKING DE ATIVIDADE):*`,
          ``,
          blocosRanking.join('\n\n'),
          ``,
          `━━━━━━━━━━━━━━━━━━━━━━━━━━`,
          `⚠️ *ATENÇÃO OPERACIONAL:*`,
          `🚨 *${semComp} supervisores* sem compromisso lançado`,
          `🚨 *${semRet} supervisores* sem início de rota (RET) no sistema`
        ].join('\n');

        // Salva sempre em OPERACAO_WHATSAPP/relatorios_por_horario/11_30/ (revisão
        // manual, mesmo padrão de 07:45 e 10:00), independente do destino.
        const outDir1130 = path.join(__dirname, '../OPERACAO_WHATSAPP/relatorios_por_horario/11_30');
        fs.mkdirSync(outDir1130, { recursive: true });
        fs.writeFileSync(path.join(outDir1130, '11_30__VITORIO.md'), resumoCampo.trim(), 'utf8');
        Object.entries(auditoria).forEach(([sigla, rel]) => {
          if (rel?.texto) fs.writeFileSync(path.join(outDir1130, `11_30__${sigla}.md`), rel.texto, 'utf8');
        });
        Object.entries(auditoria.__porGerente || {}).forEach(([chave, rel]) => {
          if (rel?.texto) fs.writeFileSync(path.join(outDir1130, `11_30__${chave.replace('::', '_')}.md`), rel.texto, 'utf8');
        });

        if (destino === 'vitorio' || destino === 'todos') {
          console.log(`🚀 Enviando Gestão de Campo Consolidada para Vitório Neto (${WHATSAPP_VITORIO})...`);
          const telefones = Array.isArray(WHATSAPP_VITORIO) ? WHATSAPP_VITORIO : [WHATSAPP_VITORIO];
          for (const tel of telefones) {
            const r = await enviarWhatsapp(tel, resumoCampo.trim());
            console.log(`  Diretoria Geral (${tel}) — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
          }
          if (destino === 'todos') {
            await R.pausaEntreEnvios(30, 6, 22);   // antiban 09/11/2026: nunca 30 s fixo
          }
        }

        if (destino === 'gerentes' || destino === 'todos') {
          console.log(`🚀 Disparando Gestão de Campo para os ${gerentes.length} gerentes...`);
          for (const g of gerentes) {
            // filial dividida: cada gerente recebe so a hierarquia dele
            const rel = (auditoria.__porGerente || {})[g.filial + '::' + String(g.gerente).toUpperCase()] || auditoria[g.filial];
            if (rel && rel.texto) {
              const r = await enviarWhatsapp(g.whatsapp, rel.texto);
              console.log(`  [${g.filial}] Enviado para ${g.gerente} — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
              await R.pausaEntreEnvios(30, 6, 22);   // antiban 09/11/2026: nunca 30 s fixo
            }
          }
        } else if (destino === 'dry_run') {
          console.log(`\n--- PREVIEW FILIAL ABC (GESTAO DE CAMPO) ---`);
          console.log(auditoria['ABC']?.texto);
        }
      }
    }
  }

  // B) Vendas & Zerados do Varejo
  if (acao === 'vendas_zerados' || acao === 'completo') {
    const coleta = await coletarVendasCompleto(repsMap, dataHoje);
    if (!coleta.completo) {   // inalcancavel: coletarVendasCompleto so devolve completo (mantido por seguranca)
      const aviso = `⚠️ *Envio das ${hora} SEGURADO*
A apuração não fechou completa (${coleta.falhas} falha(s) de consulta ao CEVEN; ${coleta.semDado.length} vendedor(es) sem dado: ${coleta.semDado.slice(0, 20).join(', ')}).
Nada foi enviado aos gerentes: relatório incompleto não sai.`;
      console.error(aviso);
      if (destino !== 'dry_run') { const tels = Array.isArray(WHATSAPP_VITORIO) ? WHATSAPP_VITORIO : [WHATSAPP_VITORIO]; for (const tel of tels) await enviarWhatsapp(tel, aviso); }
      process.exit(1);
    }
    const filialVendas = coleta.res;
    const relatorios = formatarRelatoriosVendas(filialVendas, hora);
    console.log(`✅ Vendas e Varejo Zerados apurados com sucesso.`);
    { const rb = fonteBase.resumo(); console.log(`🗄️ Base única: ${rb.base} consultas atendidas pela base · ${rb.ceven} foram ao CEVEN (${rb.velho} por dado velho).`); }

    // Salva sempre em OPERACAO_WHATSAPP/relatorios_por_horario/<hora>/ (revisão manual,
    // mesmo padrão de 07:45/10:00/11:30), independente do destino. Serve os 3 ciclos
    // que passam por aqui: 14:30, 17:00 e 18:30.
    const horaPasta = hora.replace(':', '_');
    const outDirVendas = path.join(__dirname, `../OPERACAO_WHATSAPP/relatorios_por_horario/${horaPasta}`);
    fs.mkdirSync(outDirVendas, { recursive: true });
    fs.writeFileSync(path.join(outDirVendas, `${horaPasta}__VITORIO.md`), relatorios.msgConsolidado, 'utf8');
    Object.entries(relatorios.mensagensGerentes || {}).forEach(([sigla, txt]) => {
      // 20/10/2026: o 14:30 caiu sem enviar nada porque o gerente padrao da TPH e 'Vagner / Fábio' e a barra virou pasta (ENOENT). Nome de arquivo sem / \ : * ? " < > |
      if (txt) fs.writeFileSync(path.join(outDirVendas, `${horaPasta}__${String(sigla).replace('::', '_').replace(/[\/\:*?"<>|]/g, '-')}.md`), txt, 'utf8');
    });

    if (destino === 'vitorio' || destino === 'todos') {
      console.log(`🚀 Enviando Consolidado para Vitório Neto (${WHATSAPP_VITORIO.join(', ')})...`);
      const telefones = Array.isArray(WHATSAPP_VITORIO) ? WHATSAPP_VITORIO : [WHATSAPP_VITORIO];
      for (const tel of telefones) {
        const r = await enviarWhatsapp(tel, relatorios.msgConsolidado);
        console.log(`  Diretoria Geral (${tel}) — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
      }
      if (destino === 'todos') {
        await R.pausaEntreEnvios(30, 6, 22);   // antiban 09/11/2026: nunca 30 s fixo
      }
    }

    if (destino === 'gerentes' || destino === 'todos') {
      console.log(`🚀 Disparando Parciais de Varejo para os ${gerentes.length} gerentes...`);
      for (const g of gerentes) {
        // filial dividida: cada gerente recebe SO o relatorio da sua hierarquia (chave SIGLA::GERENTE); filial inteira so quando nao ha divisao
        const txt = relatorios.mensagensGerentes[g.filial + '::' + String(g.gerente).toUpperCase()] || relatorios.mensagensGerentes[g.filial];
        if (!txt) console.log(`  ⚠️ Sem relatorio de vendas para ${g.filial} — ${g.gerente}: nao enviado.`);
        if (txt) {
          const r = await enviarWhatsapp(g.whatsapp, txt);
          console.log(`  [${g.filial}] Enviado para ${g.gerente} — Status: ${r.sucesso ? 'OK' : 'ERRO'}`);
          await R.pausaEntreEnvios(30, 6, 22);   // antiban 09/11/2026: nunca 30 s fixo
        }
      }
    } else if (destino === 'dry_run') {
      console.log(`\n--- PREVIEW CONSOLIDADO GERAL (${hora}) ---`);
      console.log(relatorios.msgConsolidado);
    }
  }

  // Se algum envio falhou, o ciclo NAO termina como sucesso e NAO e marcado como disparado (pode ser repetido).
  if (FALHAS_ENVIO > 0 && destino !== 'dry_run') {
    console.error(`\n❌ ${FALHAS_ENVIO} envio(s) de WhatsApp FALHARAM: o ciclo ${hora} NAO foi marcado como disparado.\n`);
    process.exit(1);
  }

  marcarCicloDisparado();
  console.log(`\n🏁 Execução do ciclo ${hora} finalizada com sucesso.\n`);
}

module.exports = {
  getAdminToken,
  coletarAuditoriaCampo,
  coletarVendasEZerados,
  coletarAberturaVarejo,
  formatarRelatoriosVendas,
  carregarDiretrizesOperacionais,
  carregarValidacaoVendedores,
  aplicarMostraDisparos,
  enriquecerCanalReal,
  isCanalVarejo,
  isCanalAS,
  coletarAlertaRisco,
  formatarAlertaRiscoGeral,
  formatarAlertaRiscoGerente,
  enviarWhatsapp,
  verificarPermissaoCalendario,
  GERENTES_MAP,
  carregarGerentesComCorrecoes,
  gerenteDaSupervisao,
  gerentesPorFilialDividida,
  rotuloSupervisaoFalsa,
  FILIAIS_MAP,
  WHATSAPP_VITORIO
};

if (require.main === module) {
  main().catch(console.error);
}
