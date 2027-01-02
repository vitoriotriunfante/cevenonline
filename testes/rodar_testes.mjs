// TESTES DE SEGURANCA ANTES DE PUBLICAR (criado em 03/10/2026).
// Objetivo: mexer no CFTV/TV nao pode quebrar o WhatsApp (e vice-versa). Roda sozinho antes de cada
// publicacao (publicar_tv.js) e pode ser rodado a qualquer hora:   node testes/rodar_testes.mjs
// Sai com codigo 1 se algum teste falhar. Nao acessa o CEVEN nem o banco de producao: tudo local.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(RAIZ, 'package.json'));
const ler = (rel) => readFileSync(join(RAIZ, rel), 'utf8').replace(/\r\n/g, '\n');
const imp = (rel) => import(pathToFileURL(join(RAIZ, rel)).href);

let total = 0, falhas = 0;
const ok = (cond, msg) => { total++; if (!cond) { falhas++; console.log('  FALHOU - ' + msg); } else console.log('  ok     - ' + msg); };
const secao = (t) => console.log('\n== ' + t);

function d1(db) {
  return {
    prepare(sql) {
      let a = [];
      const st = {
        bind(...x) { a = x; return st; },
        async run() { const r = db.prepare(sql).run(...a); return { meta: { changes: r.changes } }; },
        async first() { return db.prepare(sql).get(...a) || null; },
        async all() { return { results: db.prepare(sql).all(...a) }; }
      };
      return st;
    }
  };
}

// ---------------------------------------------------------------- 1. sintaxe de todo o codigo publicado
secao('1. Sintaxe de todos os arquivos (functions, pipeline, worker-cron)');
{
  const arquivos = [];
  const anda = (rel) => {
    const abs = join(RAIZ, rel);
    if (!existsSync(abs)) return;
    for (const nome of readdirSync(abs)) {
      const r = rel + '/' + nome;
      const st = statSync(join(RAIZ, r));
      if (st.isDirectory()) { if (nome !== 'node_modules') anda(r); } else if (/\.js$/.test(nome)) arquivos.push(r);
    }
  };
  ['functions', 'pipeline', 'worker-cron/src'].forEach(anda);
  let ruins = [];
  for (const rel of arquivos) {
    const src = ler(rel);
    const esm = /^\s*(export|import)\s/m.test(src);
    const r = esm
      ? spawnSync(process.execPath, ['--input-type=module', '--check'], { input: src, encoding: 'utf8' })
      : spawnSync(process.execPath, ['--check', join(RAIZ, rel)], { encoding: 'utf8' });
    if (r.status !== 0) ruins.push(rel);
  }
  ok(ruins.length === 0, `${arquivos.length} arquivos com sintaxe valida` + (ruins.length ? ' (com erro: ' + ruins.join(', ') + ')' : ''));
  // telas: script embutido de cada public/*.html precisa compilar (11/12/2026: Alertas e Cerebro ficaram em branco por uma quebra de linha dentro de uma string)
  const telasRuins = [];
  for (const nome of readdirSync(join(RAIZ, 'public')).filter((n) => n.endsWith('.html'))) {
    const s = ler('public/' + nome); const re = /<script(?![^>]*\bsrc=)(?![^>]*type=["'](?:module|application\/(?:ld\+)?json|text\/(?:template|x-))[^>]*)[^>]*>([\s\S]*?)<\/script>/g; let m;
    while ((m = re.exec(s))) { try { new Function(m[1]); } catch (e) { if (e instanceof SyntaxError && !/await|import|export/.test(e.message)) { telasRuins.push(nome + ' (' + e.message + ')'); break; } } }
  }
  ok(telasRuins.length === 0, 'scripts das telas (public/*.html) compilam' + (telasRuins.length ? ': ' + telasRuins.join(', ') : ''));
}

// ---------------------------------------------------------------- 2. teto de 6 chamadas simultaneas ao CEVEN
secao('2. Teto de 6 chamadas simultaneas ao CEVEN');
{
  const src = ler('functions/api/cron-varredura-central.js');
  ok(src.includes('concAtual') && /CONC_MAX\s*=\s*6/.test(ler('functions/_lib/concorrencia.js')) && !/CONC_MAX\s*=\s*([7-9]|\d\d)/.test(ler('functions/_lib/concorrencia.js')), 'varredura central usa pool adaptativo com teto de 6 (limite pratico do CEVEN, Vitorio 03/10)');
  const ini = src.indexOf('async function poolLimitado');
  const fim = src.indexOf('\n}\n', ini) + 3;
  const pool = new Function(src.slice(ini, fim) + '\nreturn poolLimitado;')();
  let ativos = 0, maximo = 0;
  const tarefas = Array.from({ length: 600 }, (_, i) => async () => { ativos++; maximo = Math.max(maximo, ativos); await new Promise(r => setTimeout(r, 1)); ativos--; return i; });
  const out = await pool(tarefas, 6);
  ok(maximo <= 6, `pool nunca passa de 6 simultaneas (maximo observado: ${maximo})`);
  ok(out.every((v, i) => v === i), 'resultados voltam na ordem certa');
  const lote = (arq, re) => { const m = re.exec(ler(arq)); return m ? +m[1] : null; };
  ok(lote('functions/api/cron-mapa-executivo.js', /const LOTE = (\d+)/) <= 6, 'mapa executivo: lote <= 6');
  const dl = [
    ['analises/coletar_todos_os_pdvs_e_prospects_100pct.py', /max_workers=(\d+)/g],
    ['analises/extrair_produtividade_ret_dashboard_todos.py', /max_workers=(\d+)/g],
    ['analises/extrair_historico_completo_11_filiais.js', /const CONCURRENCY = (\d+)/g],
    ['analises/extrair_tudo_devolucoes_cadastros.js', /const BATCH_SIZE = (\d+)/g],
    ['analises/extrair_segmentos_rcas.js', /const CONCURRENCY = (\d+)/g],
    ['analises/extrair_metas_dashboard_rcas.js', /const CONCURRENCY = (\d+)/g],
    ['analises/gerar_mix_gap_real.js', /const BATCH = (\d+)/g]
  ];
  for (const [arq, re] of dl) {
    const valores = [...ler(arq).matchAll(re)].map(m => +m[1]);
    ok(valores.length > 0 && valores.every(v => v <= 6), `Data Lake: nenhum passo passa de 6 simultaneas em ${arq.split('/').pop()} (${valores.join(', ')})`);
  }
}

// ---------------------------------------------------------------- 3. equipe no WhatsApp (fonte unica)
secao('3. WhatsApp aplica a equipe vinda de /api/tv-mostra');
{
  const eng = ler('pipeline/ceven_unified_engine.js');
  const ini = eng.indexOf('function aplicarMostraDisparos(repsMap) {');
  const fim = eng.indexOf('\n}\n\n// 3. Auditoria de Campo', ini) + 2;
  ok(ini > 0 && fim > ini, 'funcao aplicarMostraDisparos encontrada');
  const tmp = mkdtempSync(join(os.tmpdir(), 'equipe-'));
  const aplicar = new Function('fs', 'path', '__dirname', eng.slice(ini, fim) + '\nreturn aplicarMostraDisparos;')(
    require('node:fs'), require('node:path'), join(tmp, 'pipeline'));
  const arquivoEquipe = join(tmp, 'mostra_equipe.json');
  const lista = { origem: 'teste', filiais: { ABC: [{ rca: '1', supervisor: 'Sup Novo', mostra: true }, { rca: '2', supervisor: 'X', mostra: false }, { rca: '3', supervisor: 'MESMO', mostra: true }] } };
  writeFileSync(arquivoEquipe, JSON.stringify(lista));
  const mapa = { ABC_1: { supNome: 'SUP ANTIGO' }, ABC_2: { supNome: 'X' }, ABC_3: { supNome: 'MESMO' } };
  const r = aplicar(mapa);
  ok(r.excluidos === 1 && !mapa.ABC_2, 'vendedor marcado como fora sai do mapa');
  ok(r.corrigidos === 0 && mapa.ABC_1.supNome === 'SUP ANTIGO', 'supervisor do CEVEN (arvore viva) NAO e trocado pelo nome da Gestao de Equipe (06/10/2026: a Gestao estava velha e bagunçou o WhatsApp)');
  ok(mapa.ABC_3 && mapa.ABC_3.supNome === 'MESMO', 'quem nao mudou fica como estava');
  writeFileSync(arquivoEquipe, JSON.stringify({ origem: 'teste', filiais: { TPH: [{ rca: '10', supervisor: 'X', grupo: 'VAGNER', mostra: true }, { rca: '11', supervisor: 'Y', grupo: 'FABIO', mostra: true }] } }));
  const mapaG = { TPH_10: { supNome: 'X', gerente: 'Fábio' }, TPH_11: { supNome: 'Y', gerente: 'Vagner' } };
  aplicar(mapaG);
  ok(mapaG.TPH_10.gerente === 'Vagner' && mapaG.TPH_11.gerente === 'Fábio', 'a planilha (campo grupo) manda no gerente: VAGNER e FABIO viram Vagner e Fábio, acima da lista de nomes do codigo');
  writeFileSync(arquivoEquipe, JSON.stringify(lista));
  writeFileSync(arquivoEquipe, '{nao e json');
  const r2 = aplicar({ ABC_1: { supNome: 'A' } });
  ok(r2.excluidos === 0 && r2.corrigidos === 0, 'arquivo invalido nao quebra o envio');
  // o nome do arquivo que o motor le tem que ser o mesmo que os workflows baixam
  for (const wf of ['.github/workflows/ceven-cron-whatsapp.yml', '.github/workflows/ceven-cron-marca-propria.yml']) {
    const y = ler(wf);
    ok(y.includes('/api/tv-mostra') && y.includes('-o mostra_equipe.json'), `${wf.split('/').pop()} baixa a equipe em mostra_equipe.json`);
  }
  ok(eng.includes("'mostra_equipe.json'"), 'motor le o mesmo arquivo mostra_equipe.json');
  // Login do administrador do CEVEN: nunca escrito no codigo (repositorio publico) e falha de login nao pode ser silenciosa
  ok(!/const CEVEN_USER = '/.test(eng) && !/const CEVEN_PASS = '/.test(eng), 'motor nao tem o login do administrador escrito no codigo');
  ok(eng.includes('process.env.CEVEN_ADMIN_USER') && eng.includes('process.env.CEVEN_ADMIN_PASS'), 'motor le o login dos segredos CEVEN_ADMIN_USER / CEVEN_ADMIN_PASS');
  // 26/10/2026: o 14:30 abortou por timeout do login de admin do GitHub; o motor so le a base unica, entao sem login ele SEGUE (nao aborta)
  ok(/Erro ao autenticar no CEVEN Admin[\s\S]{0,400}seguindo so com a base unica/.test(eng) && !/Erro ao autenticar no CEVEN Admin[\s\S]{0,300}process\.exit\(1\)/.test(eng), 'falha de login do administrador NAO derruba o ciclo (tudo vem da base unica)');
  ok(/FALHAS_ENVIO\+\+/.test(eng) && /FALHAS_ENVIO > 0 && destino !== 'dry_run'[\s\S]{0,250}process\.exit\(1\)[\s\S]{0,200}marcarCicloDisparado\(\);\n  console\.log\(`\\n🏁/.test(eng), 'envio que falha derruba o ciclo e o ciclo nao e marcado como disparado');
  ok(/const LIMITE_CHAMADAS = 6;/.test(eng) && eng.includes('axios.interceptors.request.use') && eng.includes('axios.interceptors.response.use'), 'motor tem limite global de 6 chamadas simultaneas');
  { const mapa = ler('functions/api/cron-mapa-executivo.js'); const tvx = ler('desligados/tv_executiva.html');
    ok(mapa.includes('ehRecorrencia') && !mapa.includes('cnpjsOuro') && mapa.includes("includes('RECORRENCIA')"), 'TV executiva usa a tag RECORRENCIA do roteiro (nao mais a lista estatica de ouro)');
    ok(!/Ouro na Mesa|OURO NA MESA|13\.634/.test(tvx), 'tela da TV executiva nao mostra mais Ouro na Mesa nem numero fixo de alvos'); }
  { const mp = ler('scripts/gerar_marca_propria.js'); const wfmp = ler('.github/workflows/ceven-cron-marca-propria.yml');
    ok(mp.includes('FORNECEDOR_MARCA_PROPRIA = 24318') && mp.includes('catalogo_produtos_por_filial.json') && !mp.includes("readFile(path.join(__dirname, '..', 'Produtos"), 'lista de marca propria vem do catalogo (fornecedor 24318), nao do xls do Drive');
    const cat = JSON.parse(ler('config/catalogo_produtos_por_filial.json')); const iF = cat.campos.indexOf('cod_fornecedor'); const iC = cat.campos.indexOf('codprod');
    const skus = new Set(cat.linhas.filter(l => Number(l[iF]) === 24318).map(l => l[iC]));
    ok(skus.size === 36 && !skus.has(12229), `catalogo tem 36 produtos da marca propria (24318) e nao inclui o SKU 12229 (achou ${skus.size})`);
    ok(!wfmp.includes('Marcas Exclusivas.xls" .'), 'workflow de marca propria nao baixa mais o xls do Drive'); }
  { const mp = ler('scripts/gerar_marca_propria.js'); const wf = ler('.github/workflows/ceven-cron-marca-propria.yml');
    ok(mp.includes("const enviaVitorio = destino === 'todos' || destino === 'vitorio'") && (mp.match(/destino === 'todos'/g) || []).length >= 4, 'marca propria: destino=vitorio nunca envia a gerentes nem marca o ciclo (so o destino todos faz isso)');
    ok(wf.includes('github.event.inputs.destino') && wf.includes("default: 'todos'"), 'workflow de marca propria tem a opcao destino (padrao todos para o Worker, vitorio para teste)'); }
  { const w = ler('.github/workflows/ceven-cron-marca-propria.yml'); const i = w.indexOf('Gerar relatórios de Marca Própria'); const trecho = w.slice(i, i + 700);
    ok(trecho.includes('EVO_URL: ${{ secrets.EVO_URL }}') && trecho.includes('EVO_KEY: ${{ secrets.EVO_KEY }}') && trecho.includes('CEVEN_ADMIN_PASS'), 'passo que gera a marca propria recebe os segredos do WhatsApp (EVO_*) e do CEVEN'); }
  ok(!ler('public/brasileirao.html').includes('+${s.plus_lideranca} pts</span></td>') && ler('public/brasileirao.html').includes('s.plus_lideranca == null'), 'Brasileirao: coluna Plus Lideranca nao mostra "+undefined pts" quando o campo nao existe');
  { const bd = JSON.parse(ler('public/dados_brasileirao.json')); const fer = ['2026-09-07','2026-10-12','2026-11-02','2026-11-15','2026-11-20','2026-12-25'];
    ok(bd.dias_rodada.length > 0 && bd.dias_rodada.every(d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w >= 1 && w <= 5 && !fer.includes(d); }), 'jogos do Brasileirao so em dias uteis (segunda a sexta) e sem feriados: ' + bd.dias_rodada.join(', '));
    ok(bd.vendedores.every(v => v.jogos <= bd.dias_rodada.length), 'nenhum vendedor tem mais jogos do que os dias de rodada'); }
  { const c = JSON.parse(ler('config/pontuacao_brasileirao.json')).plus_lideranca_supervisor; const ap = ler('public/apresentacao-diretoria.html');
    ok(c && c.compromisso_matinal_ate_10h00.pontos === 5 && c.ret_inicio_e_execucao.obrigatorio === false && c.ret_inicio_e_execucao.pontos === 5 && !c.zero_devolucoes_equipe_no_dia && !JSON.stringify(c).includes('destravamento_de_bloqueados'), 'plus de lideranca so bonus: +5 compromisso (ate 10:00), +5 RET (recomendado), sem Fair Play, sem destravamento');
    ok(!/Destravamento de Bloqueados no Dia/.test(ap) && !/se atrasar: -15|se faltar: -35/.test(ap), 'apresentacao da diretoria sem destravamento e sem punicao no Plus'); }
  { const bd = JSON.parse(ler('public/dados_brasileirao.json')); const nomes = bd.gerentes.map(g => g.nome);
    ok(new Set(nomes).size === nomes.length && nomes.includes('Fábio Machado') && nomes.includes('Fábio Colares') && !nomes.includes('Fábio'), 'Brasileirao: gerentes homonimos de filiais diferentes ficam separados (Fábio Machado TBL e Fábio Colares TPH)');
    ok(bd.gerentes.every(g => g.filiais.length === 1 || g.nome.includes('/')), 'Brasileirao: cada gerente pertence a uma filial'); }
  { const bd = JSON.parse(ler('public/dados_brasileirao.json'));
    ok(!bd.supervisores.some(s => /^GERENTE /i.test(s.supervisor)), 'Liga dos Supervisores nao tem supervisor falso ("GERENTE MCD", "GERENTE TPH"...): sao vendedores ligados direto ao gerente');
    ok(bd.vendedores.some(v => /^GERENTE /i.test(v.supervisor)), 'os vendedores ligados direto ao gerente continuam no ranking de vendedores'); }
  { const mz = ler('public/matrizapp.html'), tv = ler('public/tvapp.html'), ge = ler('public/gestao-equipe.html');
    ok(mz.includes('const ehSupFalso') && mz.includes('sups = supsAll.filter(s => !ehSupFalso(s.nome))') && tv.includes('const ehSupFalso') && tv.includes('if (ehSupFalso(x.sup)) return;') && ge.includes('direto ao gerente'), 'supervisor falso fora das telas: "GERENTE <FILIAL>" nao aparece como supervisor na Matriz, na TV da filial e na Gestao de Equipe'); }
  { const tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), api = ler('functions/api/metas-mes.js');
    ok(tv.includes("j('/api/metas-mes'") && mz.includes("j('/api/metas-mes'") && !tv.includes("/metas_mes.json") && !mz.includes("'/metas_mes.json") && api.includes('meta_fat') && api.includes('meta_pos') && api.includes('kpisMes'), 'metas do mes da filial vem do GEROT (/api/metas-mes, kpisMes -> gerot_filial_mes; Vitorio 23/11/2026), nao do metas_mes.json estatico');
    ok(!/Meta do mês (PNA)/.test(tv + mz), 'rotulo da meta nao diz mais PNA (e do CEVEN)'); }
  { const wf = ler('.github/workflows/brasileirao-dataset.yml'), dl = ler('.github/workflows/ceven-cron-datalake.yml'), pg = ler('public/brasileirao.html');
    ok(wf.includes('scripts/coletar_plus_lideranca.js') && wf.includes('scratch/build_brasileirao_dataset.py') && wf.includes('git push') && !/\n\s*schedule:/.test(wf) && wf.includes('CEVEN_ADMIN_PASS'), 'Brasileirao gerado online: workflow coleta o Plus, gera o dataset e grava na main (sem schedule proprio)');
    ok(dl.includes('gh workflow run brasileirao-dataset.yml') && dl.includes('actions: write'), 'o Data Lake dispara o gerador do Brasileirao no fim');
    ok(pg.includes('raw.githubusercontent.com/vitoriotriunfante/cevenonline/main/public/dados_brasileirao.json') && pg.includes('gerado_em'), 'pagina do Brasileirao usa o dataset mais recente entre o do GitHub e o do site'); }
  { const bd = JSON.parse(ler('public/dados_brasileirao.json'));
    ok(!bd.supervisores.some(s => /^(GERENTE |RCAS INATIVOS|VENDA EMPRESA)/i.test(s.supervisor)), 'pseudo-supervisores (GERENTE X, RCAS INATIVOS, VENDA EMPRESA) fora da Liga dos Supervisores'); }
  { const bd = JSON.parse(ler('public/dados_brasileirao.json')); const s = bd.supervisores; let certo = true;
    for (let i = 1; i < s.length; i++) { if (s[i - 1].pts_tabela === s[i].pts_tabela && (s[i - 1].plus_lideranca || 0) < (s[i].plus_lideranca || 0)) certo = false; }
    ok(certo, 'Liga dos Supervisores: o Plus desempata (com pontos iguais, quem tem mais Plus fica na frente) e nao soma pontos');
    ok(ler('scratch/build_brasileirao_dataset.py').includes("x['pts_tabela'], x['plus_lideranca'] or 0"), 'gerador ordena por pontos, depois Plus, vitorias e saldo'); }
  { const { aplicaNaoSupervisores } = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'nao_supervisores.js')).href);
    const corpo = { filiais: {
      TBL: [{ rca: '198', supervisor: 'FABIO FURLAN MACHADO', gerente: 'Fábio' }, { rca: '1', supervisor: 'CIRLENE DE FATIMA GOMES VITORINO', gerente: 'Fábio' }],
      TPH_FABIO: [{ rca: '47', supervisor: 'CLT - Rodrigo Bertoni', gerente: 'Fábio' }],
      TBE: [{ rca: '284', supervisor: 'Alessandro de Oliveira Almeida', gerente: 'Diego' }],
      API: [{ rca: '9', supervisor: 'FABIO FURLAN MACHADO', gerente: 'Marcelo' }] } };
    aplicaNaoSupervisores(corpo); aplicaNaoSupervisores(corpo); // idempotente
    ok(corpo.filiais.TBL[0].supervisor === '' && corpo.filiais.TBL[0].supervisor_original === 'FABIO FURLAN MACHADO' && corpo.filiais.TBL[0].gerente === 'Fábio', 'nao sao supervisores: Fabio Furlan Machado (TBL) fica sem supervisor, guarda o original e continua com o gerente');
    ok(corpo.filiais.TPH_FABIO[0].supervisor === '' && corpo.filiais.TBE[0].supervisor === '', 'nao sao supervisores: Rodrigo Bertoni (TPH, com grupo e CLT) e Alessandro de Oliveira Almeida (TBE) tambem');
    ok(corpo.filiais.TBL[1].supervisor === 'CIRLENE DE FATIMA GOMES VITORINO', 'supervisor de verdade nao e tocado');
    ok(corpo.filiais.API[0].supervisor === 'FABIO FURLAN MACHADO', 'a regra e por filial: mesmo nome em outra filial nao e tocado');
    ok(corpo.nao_supervisores && corpo.nao_supervisores.lista.length >= 4 && corpo.nao_supervisores.lista.some((x) => x.nome === 'ROBERTO OTFINOSKI') && corpo.nao_supervisores.por.includes('Vitório'), 'a resposta da equipe registra a lista e quem decidiu (auditoria)');
    ok(ler('functions/api/tv-mostra.js').includes('aplicaNaoSupervisores(o)'), 'tv-mostra aplica a regra em todas as fontes (D1 e copia)'); }
  ok(ler('scratch/build_brasileirao_dataset.py').includes("if item.get('mostra') is False:"), 'Brasileirao: vendedores ocultos pela equipe (mostra:false) nao disputam a liga (ocultos pela equipe nao disputam)');
  { const cr = ler('functions/api/cron-mapa-executivo.js'), lv = ler('functions/api/mapa-executivo-live.js'), tx = ler('desligados/tv_executiva.html');
    ok(cr.includes('prod?.dia?.positivacao') && !/comVenda\+\+; aNac\.comVenda\+\+; aFil\.pedidos\+\+/.test(cr) && cr.includes('aF.pedidos += pedDigRca') && cr.includes('pegaRec(sig).pedidosCampo'), 'pedidos colocados da TV executiva = pedidos digitados hoje de TODOS os vendedores (rota e fora da rota); so a media pedidos/visita usa o varejo');
    ok(cr.includes('recorrencia_resumo_live') && cr.includes('ocultos.add') && lv.includes('recorrencia'), 'recorrencia na rota conta TODOS os clientes com a tag (com ou sem coordenada), sem vendedor oculto');
    ok(tx.includes('MAPA_PDVS.recorrencia'), 'TV executiva mostra o total real de recorrencia (chip, card e tabela por filial)'); }
  { const an = ler('public/animacoes/tv-animacoes.js'); const dir = join(RAIZ, 'public', 'animacoes', 'videos');
    ok(an.includes('function proximoDoBaralho') && an.includes('proximoDoBaralho(nivel, prontos)') && !/prontos\[Math\.floor\(Math\.random\(\) \* prontos\.length\)\]/.test(an), 'baralho dos videos: sorteio sem repetir e sem o mesmo duas vezes seguidas (nao e mais Math.random puro)');
    const listados = [...an.matchAll(/'\/animacoes\/videos\/([a-z_0-9]+\.mp4)'/g)].map(m => m[1]);
    const faltam = [...new Set(listados)].filter(f => !existsSync(join(dir, f)));
    ok(listados.filter(f => f.startsWith('gol_')).length >= 20, 'a TV lista os 20 videos de gol (gol_1 a gol_20)');
    ok(faltam.every(f => f === 'gol_20.mp4' || ['defesa_1.mp4','defesa_2.mp4','defesa_3.mp4','defesa_4.mp4','defesa_5.mp4','defesa_6.mp4','hattrick_1.mp4','semanainvicta_1.mp4','golcontra_1.mp4','golcontra_2.mp4','campeao_1.mp4','goleada_1.mp4'].includes(f)), 'todo video de gol/lance listado existe na pasta (faltando: ' + (faltam.join(', ') || 'nenhum') + ')'); }
  { const vs = ler('functions/api/varredura-status.js').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
    ok(vs.includes('SELECT rca_codigo, updated_at FROM varredura_central_rca') && !/\b(INSERT|UPDATE|DELETE)\b/.test(vs) && !vs.includes('fetch('), 'varredura-status e so leitura do D1 (nao grava e nao chama o CEVEN)'); }
  { const cr = ler('functions/api/cron-mapa-executivo.js'), tv = ler('functions/api/tv-vendedor.js'), mz = ler('public/matrizapp.html');
    ok(!cr.includes('DELETE FROM resumo_executivo_live') && cr.includes('ON CONFLICT (filial_sigla, data_ref) DO UPDATE SET') && !/INSERT OR REPLACE INTO resumo_executivo_live/.test(cr) && !cr.includes('mes_faturado = excluded'), 'totais do mes da TV executiva nao sao zerados: o mapa grava so as colunas do dia (o mes e do cron-faturado-mes)');
    ok(cr.includes('dia.total_programado') && cr.includes('dia.visitas_na_rota') && cr.includes('dia.visitas_com_venda') && cr.includes('&& !ocultoRca'), 'visitas da TV executiva = contadores oficiais do CEVEN (programadas, na rota, com venda) e sem vendedores ocultos');
    ok(tv.includes('visitas_na_rota') && tv.includes('valorVendaAtual') && tv.includes('valorAtual'), 'tv-vendedor expoe as visitas oficiais e o valor do pedido de hoje por cliente');
    ok(mz.includes('feitasCeven') && mz.includes('rotaCeven') && mz.includes('(CEVEN)'), 'Matriz mostra as mesmas visitas oficiais do CEVEN que a TV executiva'); }
  { const cl = ler('functions/api/cron-lances.js'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), an = ler('public/animacoes/tv-animacoes.js');
    const semDuplo = (src) => src.includes('ehInativo && !ehRecorrencia') && !/\(ehInativo \|\| ehRecorrencia\)/.test(src);
    ok(semDuplo(cl) && semDuplo(tv) && semDuplo(mz), 'recorrencia vira so defesa: cliente com a tag RECORRENCIA nao gera mais gol de resgate junto com a defesa (coletor, TV e Matriz)');
    ok(/defesa: \['\/animacoes\/videos\/defesa_1\.mp4'/.test(an) && an.includes('defesa_6.mp4'), 'a TV lista os videos de defesa (defesa_1 a defesa_6)');
    ok(mz.includes('${vPed > 0 ?'), 'popup da Defesa na Matriz nao mostra "VALOR DA VENDA R$ 0" quando nao ha valor'); }
  { const fontes = ['functions/api/cron-lances.js', 'public/tvapp.html', 'public/matrizapp.html'].map(f => ler(f));
    ok(fontes.every(s => s.includes('function impedimentoGpsConfiavel') && s.includes('IMP_GPS_MAX_M = 5000') && !/distM > 500 && distM <= 20000/.test(s)), 'impedimento de GPS so com dado confiavel: entre 500 m e 5 km e sem ponto de check-out repetido (coletor, TV e Matriz iguais)');
    const corpo = fontes[0].slice(fontes[0].indexOf('const IMP_GPS_MIN_M'), fontes[0].indexOf('function horariosCheckinDoDia'));
    const dist = (a, b, c2, d) => { const R = 6371000, rad = x => x * Math.PI / 180, dLa = rad(c2 - a), dLo = rad(d - b); const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c2)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)); };
    const f = new Function('distanciaM', corpo + '; return impedimentoGpsConfiavel;')(dist);
    const mk = (clat, clon) => ({ checkout_lat: clat, checkout_lon: clon });
    const v1 = { cl: [mk(-23.2496, -45.8313), mk(-23.2496, -45.8313), mk(-22.9, -45.6)] };   // Fernanda: o MESMO ponto em 2 visitas
    ok(f(v1, v1.cl[0], 8394) === false, 'GPS parado (mesmo check-out em 2 visitas) nao vira impedimento, mesmo a 8 km');
    const v2 = { cl: [mk(-23.6433, -45.4404)] };
    ok(f(v2, v2.cl[0], 19752) === false && f(v2, v2.cl[0], 537000) === false, 'check-out acima de 5 km (posicao aproximada ou ponto-padrao) nao vira impedimento');
    const v3 = { cl: [mk(-23.50, -46.10), mk(-23.60, -46.20)] };
    ok(f(v3, v3.cl[0], 1200) === true, 'check-out entre 500 m e 5 km, em ponto que nao se repete, continua sendo impedimento');
    ok(f(v3, v3.cl[0], 480) === false && f(v3, v3.cl[0], null) === false, 'ate 500 m ou sem coordenada nao e impedimento');
    const vE = { cl: [mk(-23.2493, -45.9245)] };      // check-out na sede (Rua Miracema, SJC), cliente a 3 km: antes virava impedimento
    ok(f(vE, vE.cl[0], 3000) === false, 'ponto da empresa nunca vira impedimento: check-out na sede (Rua Miracema, SJC) nao pune o vendedor, mesmo com o cliente a 3 km');
    const vE2 = { cl: [mk(-22.8903, -47.0498)] };      // Campinas (outro ponto da empresa), a ~50 m do ponto
    ok(f(vE2, vE2.cl[0], 2500) === false, 'o ponto de Campinas (Triunfante) tambem nao pune'); }
  { const cl = ler('functions/api/cron-lances.js');
    const semProva = ['gol_super|', 'gol_relampago|', 'gol_acrescimos|', 'gol_hattrick|', 'gol_meta1t|', 'gol_conversao|', 'gol_goleada|', 'gol_campeao|', 'golcontra_dev|', 'ver_dev|', 'vis11|', 'ven10|']
      .filter(k => !new RegExp('chave: `' + k.replace('|', '\\|') + '[^\\n]*prova:').test(cl));
    ok(semProva.length === 0 && cl.includes('obs: l.prova'), 'todo lance do vendedor grava a PROVA (numero que o gerou) em obs, para auditoria' + (semProva.length ? ' — faltam: ' + semProva.join(', ') : '')); }
  { const vc = ler('functions/api/cron-varredura-central.js');
    ok(/getJson\(urlRca\('produtividade', rca\)(, \d)?\)\), (CONC|concAtual), t0 \+ PRAZO_PRODUTIVIDADE_MS\)/.test(vc) && vc.includes('inicioMaxLote') && vc.includes('updated_at AS ua') && vc.includes('const prazoFria'), 'varredura: etapa quente tem PRAZO, vai do mais antigo ao mais novo e a etapa fria tem fatia propria (sem prazo a funcao era cortada antes de gravar e a varredura parava)'); }
  { const a = ler('public/matrizapp.html'), b = ler('public/tvapp.html');
    ok([a, b].every(t => t.includes("if (!poolAlertas.length && P.get('replay') !== '1') return;")), 'lance automatico NAO recicla lance antigo (so com ?replay=1): acabou o mesmo gol/penalti reaparecendo centenas de vezes'); }
  { const g = ler('public/gestao-equipe.html'), dv = ler('public/divergencias.html');
    ok(g.includes('id="painel-divergencias"') && g.includes('function incluirDivergencia') && g.includes("/api/divergencias") && /grupo, mostra: !!mostra/.test(g), 'Gestao de Equipe tem o painel de divergencias com o CEVEN (Diretoria decide aqui; o grupo TPH/MCD vai junto)');
    ok(!/planilha/i.test(dv.replace(/[a-z_]*planilha[a-z_]*/g, '')) && dv.includes('/gestao-equipe'), 'pagina de divergencias fala em Gestao de Equipe (a planilha do Drive nao e fonte) e leva para ela'); }
  { const an2 = ler('public/animacoes/tv-animacoes.js'), tv2 = ler('public/tvapp.html'), mz2 = ler('public/matrizapp.html');
    ok(['hattrick_1', 'hattrick_2', 'semanainvicta_1', 'semanainvicta_2', 'golcontra_1', 'golcontra_2', 'golcontra_3', 'vermelho_4'].every(n => an2.includes('/animacoes/videos/' + n + '.mp4')), 'a TV lista os videos novos (hat-trick, semana invicta, gol contra, vermelho_4)');
    ok(tv2.includes("videoNome = 'golcontra'") && mz2.includes("videoNome = 'golcontra'") && !mz2.includes("animGolContra) { duracaoAnim = 12000 + variaMs(); videoNome = 'amarelo'"), 'gol contra toca video de gol contra (antes tocava penalti na TV da filial e amarelo na Matriz)'); }
  { const wa = ler('.github/workflows/ceven-cron-whatsapp.yml'), mp = ler('.github/workflows/ceven-cron-marca-propria.yml'), mzz = ler('public/matrizapp.html'), tvv = ler('public/tvapp.html'), ep = ler('functions/api/brasileirao-lances.js'), cl2 = ler('functions/api/cron-lances.js');
    ok(!wa.includes('reset --soft') && !mp.includes('reset --soft') && wa.includes('reset --mixed') && mp.includes('reset --mixed'), 'commit automatico dos workflows do WhatsApp usa reset --mixed (o --soft desfazia o trabalho de outras sessoes)');
    ok([mzz, tvv].every(h => h.includes('TEMPO NO CLIENTE') && h.includes('bt-gc') && h.includes('Vendedor ligado direto ao gerente')), 'popup de todo lance de cliente mostra check-in, check-out e TEMPO NO CLIENTE; supervisor vazio vira "ligado direto ao gerente"; botao Gol Contra na barra de testes');
    ok(mzz.includes('METRICA_FILIAL') && mzz.includes('Score da filial'), 'Matriz: score/criticidade da filial iguais no foco, na lista e nos popups');
    ok(ep.includes('lances_excluidos_liga') && cl2.includes('tagsConhecidas'), 'lances retirados da liga ficam numa tabela com motivo; gol de resgate nao nasce sem a tag de recorrencia informada'); }
  ok(!/const EVO_KEY = '/.test(eng) && !/const EVO_URL = '/.test(eng) && eng.includes('process.env.EVO_URL') && eng.includes('process.env.EVO_KEY'), 'servidor de WhatsApp vem dos segredos EVO_URL / EVO_KEY (nada no codigo)');
  for (const wf of ['.github/workflows/ceven-cron-whatsapp.yml', '.github/workflows/ceven-cron-marca-propria.yml']) {
    const y = ler(wf);
    ok(y.includes('EVO_URL: ${{ secrets.EVO_URL }}') && y.includes('EVO_KEY: ${{ secrets.EVO_KEY }}'), `${wf.split('/').pop()} entrega EVO_URL/EVO_KEY ao motor`);
  }
  for (const wf of ['.github/workflows/ceven-cron-whatsapp.yml', '.github/workflows/ceven-cron-marca-propria.yml']) {
    const y = ler(wf);
    ok(y.includes('.esporadicos.datas_autorizadas') && !y.includes('grep -q "\\"$DATA_HOJE\\"" config/diretrizes'), `${wf.split('/').pop()}: autorizacao esporadica so olha a lista de autorizadas (feriado nao se autoriza sozinho)`);
  }
  for (const wf of ['.github/workflows/ceven-cron-whatsapp.yml', '.github/workflows/ceven-cron-marca-propria.yml']) {
    const y = ler(wf);
    ok(y.includes('CEVEN_ADMIN_USER: ${{ secrets.CEVEN_ADMIN_USER }}') && y.includes('CEVEN_ADMIN_PASS: ${{ secrets.CEVEN_ADMIN_PASS }}'), `${wf.split('/').pop()} entrega o login do administrador ao motor`);
  }
}

// ---------------------------------------------------------------- 4. contrato da lista de equipe
secao('4. Contrato da lista de equipe (o que TVs e WhatsApp esperam)');
{
  const j = JSON.parse(ler('public/mostra_vendedores.json'));
  const siglas = Object.keys(j.filiais || {});
  ok(siglas.length >= 11, `lista traz as filiais (${siglas.length})`);
  let total_ = 0, defeitos = 0;
  for (const s of siglas) for (const v of j.filiais[s]) { total_++; if (!v.rca || typeof v.mostra !== 'boolean' || typeof v.supervisor !== 'string') defeitos++; }
  ok(total_ >= 400, `lista tem vendedores suficientes (${total_})`);
  ok(defeitos === 0, 'todo vendedor tem rca, supervisor e mostra verdadeiro/falso');
}

// ---------------------------------------------------------------- 5. agenda do Worker coerente
secao('5. Agenda do Worker (wrangler.toml x index.js)');
{
  const toml = ler('worker-cron/wrangler.toml');
  const bloco = toml.slice(toml.indexOf('crons = ['), toml.indexOf(']', toml.indexOf('crons = [')));
  const cronsToml = [...bloco.matchAll(/"([0-9*\/, -]+ [0-9*\/, -]+ [0-9*] [0-9*] [0-9*,\/-]+)"/g)].map(m => m[1]).sort();
  const js = ler('worker-cron/src/index.js');
  const cronsJs = [...js.matchAll(/'([0-9*\/, -]+ [0-9*\/, -]+ [0-9*] [0-9*] [0-9*,\/-]+)'\s*:/g)].map(m => m[1]).sort();
  // 21/11/2026: desde 16/11 (CEVEN desligado por ordem do Vitorio) o Worker tem UM relogio, de 15 em 15 min (GEROT, Clube, Liga, MONITOR.IA piloto)
  // 28/11/2026: + relogio de 5 min da CEVEN Partner API (API oficial; time do CEVEN liberou chamadas de 1 em 1 s). O scraping antigo segue desligado.
  ok(JSON.stringify(cronsToml) === JSON.stringify(['*/5 * * * *', '2-59/15 * * * *']), `wrangler.toml tem so os relogios de 15 min e o de 5 min da Partner API — tem: ${cronsToml.join(', ')}`);
  ok(/const CEVEN_DESLIGADO = true;/.test(js), 'index.js com CEVEN_DESLIGADO = true (os gatilhos antigos do CEVEN ficam no codigo, desligados)');
  ok(!cronsToml.some(c => /\* \* 1-5$/.test(c)), 'nenhum gatilho usa dia da semana 1-5 (no Cloudflare 1 = domingo)');
  ok(!cronsToml.some(c => /^\*\/2 /.test(c)), 'nenhum relogio de 2 em 2 min (era o da varredura do CEVEN)');
}

// ---------------------------------------------------------------- 5b. relogios da TV no Worker
secao('5b. Relogios da TV no Worker (varredura, lances, mapa, faturado)');
{
  const w = (await imp('worker-cron/src/index.js')).default;
  const original = globalThis.fetch;
  const chamadas = [];
  globalThis.fetch = async (url) => { chamadas.push(String(url)); return { status: 200 }; };
  // 21/11/2026: com o CEVEN desligado, os gatilhos antigos da TV nao chamam nada; o relogio de 15 min so dispara workflows e o MONITOR.IA piloto
  for (const cron of ['*/2 * * * *', '4-59/5 * * * *', '2-59/5 * * * *']) {
    chamadas.length = 0;
    await w.scheduled({ cron }, {}, {});
    ok(!chamadas.some((u) => /ceven-cftv-matrix\.pages\.dev\/api\/cron-(varredura|lances|mapa|piloto)/.test(u)), `gatilho antigo "${cron}" nao chama a varredura do CEVEN (desligado)`);
  }
  { const src = ler('worker-cron/src/index.js'); ok(src.includes("'/api/monitoria-piloto?filial=' + f") && /for \(const f of \[/.test(src), 'MONITOR.IA piloto: o relogio chama uma filial por vez'); }
  { const src = ler('worker-cron/src/index.js'); ok(src.includes("event.cron === '2-59/15 * * * *'") && src.includes("dispararWorkflow(env, 'brasileirao-dataset.yml'") && src.includes('h >= 7 && h <= 20'), 'Liga ao vivo: o relogio de 15 em 15 min dispara brasileirao-dataset.yml (seg-sex, 07h-20h45 BRT)');
  }
  // os 4 workflows manuais da TV foram apagados em 25/10/2026 (duplicavam o relogio da Cloudflare); fica o do datalake
  for (const wf of ['tv-varredura-central-cron', 'tv-lances-cron', 'tv-executiva-mapa-live', 'tv-faturado-mes-cron']) ok(!existsSync(`.github/workflows/${wf}.yml`), `${wf}.yml apagado (nao volta)`);
  for (const wf of ['ceven-cron-datalake']) {
    const y = ler(`.github/workflows/${wf}.yml`);
    ok(!/^\s*schedule:/m.test(y) && /workflow_dispatch/.test(y), `${wf}.yml sem agendamento proprio no GitHub (quem dispara e o Worker) e com execucao manual`);
  }
  // uma chamada que falha nao derruba o gatilho
  globalThis.fetch = async () => { throw new Error('site fora do ar'); };
  let derrubou = false;
  try { await w.scheduled({ cron: '*/2 * * * *' }, {}, {}); } catch (e) { derrubou = true; }
  ok(!derrubou, 'erro em uma chamada nao derruba o gatilho da TV');
  // gatilho desconhecido e ignorado sem chamar nada
  chamadas.length = 0; globalThis.fetch = async (u) => { chamadas.push(String(u)); return { status: 200 }; };
  await w.scheduled({ cron: '1 2 3 4 5' }, {}, {});
  ok(chamadas.length === 0, 'gatilho desconhecido nao chama nada');
  globalThis.fetch = original;
}

// ---------------------------------------------------------------- 5c. coleta de lances reaproveita a coleta central
secao('5c. Coleta de lances usa os dados da varredura central (menos chamadas ao CEVEN)');
{
  const cl = ler('functions/api/cron-lances.js');
  ok(cl.includes('&central=1'), 'cron-lances pede ao tv-vendedor os dados da varredura central (central=1)');
  const lote = +(/const LOTE = (\d+)/.exec(cl) || [])[1];
  ok(lote * 2 <= 6, `lote de ${lote} vendedores x 2 historicos simultaneos <= 6 chamadas ao CEVEN`);
  const { onRequestGet } = await imp('functions/api/tv-vendedor.js');
  const agoraUtc = (menosMin) => new Date(Date.now() - menosMin * 60000).toISOString().replace('T', ' ').slice(0, 19);
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const dash = { nome: 'TESTE', financeiro: { meta: 1000, faturado: 500, pendente: 10, devolucao: 0 }, positivacao: { meta: 10, realizado: 4 } };
  const prod = { dia: { dig_pedido: 300, positivacao: 1, total_programado: 3, visitas_com_venda: 1 } };
  const rot = [{ id_cliente: '11', id: '11', nome_cliente: 'A', status: 'EFETIVADO', checkin_horario: '00:01:00' }, { id_cliente: '12', id: '12', nome_cliente: 'B', status: 'ABERTO' }];
  const linha = (minAtras, extra = {}) => ({ roteiro_json: JSON.stringify(rot), produtividade_json: JSON.stringify(prod), dashboard_json: JSON.stringify(dash), updated_at: agoraUtc(minAtras), ...extra });
  const envCom = (row) => ({ DB: { prepare: () => ({ bind: () => ({ first: async () => row }) }) } });
  const original = globalThis.fetch;
  const chamar = async (query, row) => {
    const urls = [];
    globalThis.fetch = async (u) => { urls.push(String(u)); return { ok: true, text: async () => JSON.stringify(String(u).includes('historico-cliente') ? { ultimas_visitas: [] } : (String(u).includes('dashboard') ? dash : String(u).includes('produtividade') ? prod : rot)) }; };
    const r = await onRequestGet({ request: { url: `https://x.pages.dev/api/tv-vendedor?filial=tbl&id=5${query}` }, env: envCom(row) });
    const corpo = await r.json();
    const base = urls.filter(u => /\/api\/rca\/(dashboard|produtividade|roteiro-hoje)/.test(u)).length;
    const hist = urls.filter(u => u.includes('historico-cliente')).length;
    return { corpo, base, hist };
  };
  // 28/11/2026: varredura_central_rca congelada desde 16/11 nao e mais lida (Sprint 1 tri-fonte); sem GEROT/Clube no D1 vai ao CEVEN ao vivo (liberado pelo time do CEVEN)
  { const r = await chamar('&central=1', linha(3)); ok(r.base === 3, `central=1 sem GEROT/Clube no D1: ignora a varredura congelada e consulta o CEVEN ao vivo (${r.base} chamadas base)`); ok(r.corpo.meta_fat === 1000 && r.corpo.clientes.length === 2, 'e o resultado traz os mesmos campos (meta, clientes)'); }
  { // DADO DE ONTEM: roteiro com cliente de outra data, ou com check-in depois da hora de agora, nao pode gerar lance
    const copia = rot.map((c) => ({ ...c }));
    rot.splice(0, rot.length, { ...copia[0], data_visita: '2026-01-01' }, copia[1]);
    let r = await chamar('&central=1', linha(3));
    ok(r.corpo.rota_antiga === true && r.corpo.clientes.length === 0, 'roteiro com cliente de OUTRA data (ontem) e descartado: rota_antiga e nenhum cliente');
    rot.splice(0, rot.length, { ...copia[0], data_visita: hoje, checkin_horario: '23:59:00' }, copia[1]);
    // relogio fixo as 15h de Brasilia: a regra so descarta check-in mais de 3 h a frente; depois das 21h o teste falhava sozinho (25/10/2026)
    { const D0 = Date, T = D0.parse(hoje + 'T15:00:00-03:00'); globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
      try { r = await chamar('&central=1', linha(3)); } finally { globalThis.Date = D0; } }
    ok(r.corpo.rota_antiga === true && r.corpo.clientes.length === 0, 'roteiro com check-in as 23:59 (depois da hora de agora) e descartado como dado de ontem');
    rot.splice(0, rot.length, { ...copia[0], data_visita: hoje }, copia[1]);
    r = await chamar('&central=1', linha(3));
    ok(r.corpo.rota_antiga === false && r.corpo.clientes.length === 2, 'roteiro de hoje com check-in ja ocorrido continua valendo');
    rot.splice(0, rot.length, ...copia);
  }
        { const r = await chamar('&central=1', null); ok(r.base === 3, 'sem dado central do vendedor: consulta o CEVEN'); }
  { const r = await chamar('', linha(3)); ok(r.base === 3, 'a tela da TV (sem central=1) segue consultando o CEVEN ao vivo'); }
  globalThis.fetch = original;
}

// ---------------------------------------------------------------- 6. senha da equipe
secao('6. Senha da Diretoria (entrar, salvar e aprovar)');
const { exigeSenhaEquipe } = await imp('functions/_lib/senha_equipe.js');
{
  const raw = new (require('better-sqlite3'))(':memory:');
  const DB = d1(raw);
  const env = { EQUIPE_SENHA: 'segredo-de-teste', DB };
  const req = (senha, ip = '1.1.1.1') => ({ headers: { get: (k) => (k === 'X-Equipe-Senha' ? senha : k === 'CF-Connecting-IP' ? ip : null) } });
  const st = (r) => (r ? r.status : 'liberado');
  ok(st(await exigeSenhaEquipe(req('x'), { DB }, {})) === 503, 'sem o segredo configurado: bloqueado (503)');
  ok(st(await exigeSenhaEquipe(req(null), env, {})) === 401, 'sem senha: 401');
  ok(st(await exigeSenhaEquipe(req('errada'), env, {})) === 401, 'senha errada: 401');
  ok(st(await exigeSenhaEquipe(req('segredo-de-teste'), env, {})) === 'liberado', 'senha certa: liberado');
  for (let i = 0; i < 4; i++) await exigeSenhaEquipe(req('chute' + i), env, {});
  ok(st(await exigeSenhaEquipe(req('segredo-de-teste'), env, {})) === 429, 'apos 5 erros o IP fica bloqueado, mesmo com a senha certa');
  ok(st(await exigeSenhaEquipe(req('segredo-de-teste', '9.9.9.9'), env, {})) === 'liberado', 'outro IP nao e afetado');
}

// ---------------------------------------------------------------- 7. aprovacao da equipe (fluxo completo)
secao('7. Aprovacao da Gestao de Equipe de ponta a ponta');
{
  const { onRequestPost } = await imp('functions/api/equipe-solicitacoes.js');
  const Database = require('better-sqlite3');
  const novo = () => {
    const raw = new Database(':memory:');
    raw.exec("CREATE TABLE solicitacoes_ajuste_equipe (id INTEGER PRIMARY KEY AUTOINCREMENT, criado_em TEXT, filial TEXT NOT NULL, gerente_nome TEXT, rca_id TEXT NOT NULL, rca_nome TEXT NOT NULL, tipo_acao TEXT NOT NULL, motivo TEXT, dados_extras TEXT, status TEXT DEFAULT 'PENDENTE', respondido_por TEXT, respondido_em TEXT, parecer_diretoria TEXT)");
    raw.exec("INSERT INTO solicitacoes_ajuste_equipe (id, criado_em, filial, gerente_nome, rca_id, rca_nome, tipo_acao, status) VALUES (2,'x','ABC','Marcos','1104','TESTE','ATIVAR','PENDENTE')");
    return raw;
  };
  const viva = () => ({ origem: 'drive', filiais: { ABC: [{ rca: '1104', nome: 'TESTE', canal: 'VJ', supervisor: 'S', gerente: 'G', mostra: false }, { rca: '236', nome: 'OUTRO', canal: 'VJ', supervisor: 'S', gerente: 'G', mostra: true }] } });
  const req = (corpo, senha) => ({ url: 'https://x.pages.dev/api/equipe-solicitacoes', headers: { get: (k) => (k === 'X-Equipe-Senha' ? senha : '2.2.2.2') }, json: async () => corpo });
  const corpo = { acao: 'APROVAR', solicitacao_id: 2, usuario: 'V', parecer: 'ok' };
  const fetchOriginal = globalThis.fetch;
  {
    const raw = novo(); const env = { DB: d1(raw), EQUIPE_SENHA: 'abc', ASSETS: { fetch: async () => ({ ok: false }) } };
    globalThis.fetch = async () => ({ ok: true, json: async () => viva() });
    const r = await onRequestPost({ request: req(corpo, 'errada'), env });
    ok(r.status === 401, 'senha errada: 401');
    ok(raw.prepare('SELECT status FROM solicitacoes_ajuste_equipe WHERE id=2').get().status === 'PENDENTE', 'e a solicitacao continua pendente');
  }
  {
    const raw = novo(); const env = { DB: d1(raw), EQUIPE_SENHA: 'abc', ASSETS: { fetch: async () => ({ ok: false }) } };
    globalThis.fetch = async () => ({ ok: true, json: async () => viva() });
    const r = await onRequestPost({ request: req(corpo, 'abc'), env });
    ok(r.status === 200, 'senha certa: aprovado');
    ok(raw.prepare('SELECT status FROM solicitacoes_ajuste_equipe WHERE id=2').get().status === 'APROVADO', 'status vira APROVADO');
    const b = JSON.parse(raw.prepare('SELECT conteudo_json FROM config_equipe_soberana WHERE id=1').get().conteudo_json);
    ok(b.filiais.ABC.find(v => v.rca === '1104').mostra === true, 'a base e gravada com o vendedor ativo');
    ok(raw.prepare('SELECT COUNT(*) n FROM audit_alteracoes_equipe').get().n === 1, 'auditoria gravada');
  }
  {
    const raw = novo(); const env = { DB: d1(raw), EQUIPE_SENHA: 'abc', ASSETS: { fetch: async () => ({ ok: false }) } };
    globalThis.fetch = async () => { throw new Error('fora do ar'); };
    const r = await onRequestPost({ request: req(corpo, 'abc'), env });
    ok(r.status === 502, 'sem nenhuma base disponivel: erro 502');
    ok(raw.prepare('SELECT status FROM solicitacoes_ajuste_equipe WHERE id=2').get().status === 'PENDENTE', 'nao fica "aprovado" sem ter aplicado');
  }
  globalThis.fetch = fetchOriginal;
}

// ---------------------------------------------------------------- 8. contagem de lances (sem duplicata)
secao('8. Lances do Brasileirao contados uma vez so');
{
  const { onRequestGet } = await imp('functions/api/brasileirao-lances.js');
  const linhas = [
    { chave: 'TBL|gol_super|1', filial: 'MTZ', nivel: 'gol', hora_sp: '10:00:05' },
    { chave: 'gol_super|1', filial: 'TBL', nivel: 'gol', hora_sp: '10:00:00' },
    { chave: 'sup|2026-10-03', filial: 'TBL', nivel: 'supervisor', hora_sp: '11:00:00' },
    { chave: 'sup|2026-10-03', filial: 'API', nivel: 'supervisor', hora_sp: '11:00:00' },
    { chave: 'MTZ|sup|2026-10-03', filial: 'MTZ', nivel: 'supervisor', hora_sp: '11:30:00' }
  ];
  const env = { DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: linhas }) }) }) } };
  const r = await onRequestGet({ request: { url: 'https://x.pages.dev/api/brasileirao-lances?dia=2026-10-03' }, env });
  const j = await r.json();
  ok(j.total === 4 && j.duplicados_removidos === 1, `5 linhas viram 4 lances (1 duplicata removida) -> total ${j.total}, removidas ${j.duplicados_removidos}`);
  const gol = (j.lances || []).find(l => l.nivel === 'gol');
  ok(gol && gol.filial === 'TBL' && gol.hora === '10:00:00', 'o gol fica na filial real e com a menor hora');
  ok((j.lances || []).filter(l => l.nivel === 'supervisor').length === 3, 'lances de supervisor de filiais diferentes continuam separados');
}

// ---------------------------------------------------------------- 8b. conta do Plus de Lideranca (sem rede)
// 27/11/2026: no Windows o atalho da Microsoft Store (WindowsApps\python.exe) existe mas nao e Python: sai com 9009 -> conta como "sem Python"
function semPython(r) {
  if (r.error && r.error.code === 'ENOENT') return true;
  return r.status === 9009 || /Microsoft Store|Python n.o foi encontrado|Python was not found/i.test(String(r.stderr || '') + String(r.stdout || ''));
}
secao('8b. Plus de Lideranca do supervisor: +5 compromisso (ate 10:00), +5 RET, sem punicao');
{
  const r = spawnSync('python', [join(RAIZ, 'testes', 't_plus.py')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (semPython(r)) {
    console.log('  pulado - Python nao encontrado neste computador');
  } else {
    (r.stdout || '').split('\n').filter(l => /^\s+(ok|FALHOU)/.test(l)).forEach(l => ok(/ok\s+-/.test(l), l.replace(/^\s+(ok|FALHOU)\s+-\s+/, '')));
    ok(r.status === 0, 'teste da conta do Plus terminou sem erro');
  }
}

// ---------------------------------------------------------------- 8c. varredura central em camadas (pedidos quase em tempo real)
secao('8c. Varredura central em camadas: pedido a cada 2 min, resto em fatias, trava unica e teto de 6 chamadas');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_varredura.mjs')).href)).default;
  await t(ok);
  const toml = ler('worker-cron/wrangler.toml'), idx = ler('worker-cron/src/index.js');
  ok(!toml.includes('"*/2 * * * *"') && /CEVEN_DESLIGADO = true/.test(idx), 'varredura central do CEVEN sem relogio enquanto o CEVEN esta desligado (16/11/2026)');
}

// ---------------------------------------------------------------- 8d. WhatsApp: TPH e MCD divididos por gerente em todos os ciclos
secao('8d. WhatsApp: TPH e MCD saem divididos por gerente em 11:30, 14:30, 17:00 e 18:30');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_whatsapp_gerentes.mjs')).href)).default;
  await t(ok, RAIZ);
}

// ---------------------------------------------------------------- 8e. Semana Invicta: gatilho do lance (TV e Matriz)
secao('8e. Semana Invicta: o servidor confere a semana fechada e grava o lance; TV e Matriz mostram o popup com video');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_semana_invicta.mjs')).href)).default;
  await t(ok, RAIZ);
  const tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), pr = ler('scratch/build_brasileirao_dataset.py'), tl = ler('functions/api/tv-lances.js');
  ok([tv, mz].every(h => h.includes("item.tipo === 'semanainvicta'") && h.includes('INVICTA_AVISADA') && h.includes('SEMANA INVICTA')), 'TV da filial e Matriz tem o popup da Semana Invicta e avisam uma vez');
  ok(tl.includes("'semanainvicta'") && pr.includes('_pts_api'), 'tv-lances aceita o lance semanainvicta e o ranking usa os pontos do endpoint (os do popup)');
}

// ---------------------------------------------------------------- 8f. Gol Qualificado (bronze a platina)
secao('8f. Gol Qualificado: nivel pelas industrias do pedido, carteira so Mondelez, extra nos pontos');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_qualificacao_gol.mjs')).href)).default;
  await t(ok, RAIZ);
  const tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), cl = ler('functions/api/cron-lances.js'), tvv = ler('functions/api/tv-vendedor.js');
  ok([tv, mz].every(h => h.includes('qualificaGolUI') && h.includes('QUALIFICAÇÃO')) && cl.includes('qualificaGol(v.carteira, c)') && tvv.includes('industriasDoPedido'), 'TV, Matriz, cron de lances e tv-vendedor usam o Gol Qualificado');
  // motor do WhatsApp: corte/bloqueio/comprou so do pedido do proprio RCA (numero = RCA + 6 digitos)
  {
    const eng = ler('pipeline/ceven_unified_engine.js');
    const ini = eng.indexOf('function ehPedidoDoRca'), fim = eng.indexOf('}\n', ini) + 1;
    const ehDono = new Function(eng.slice(ini, eng.indexOf('function donoDoPedido')) + '; return ehPedidoDoRca;')();
    const dono = new Function(eng.slice(ini, eng.indexOf("n.slice(0, -6) : '';")) + "n.slice(0, -6) : ''; }; return donoDoPedido;")();
    ok(dono('108600094', ['1086', '60']) === '1086' && dono('5500000561', ['550', '55']) === '550' && dono('10000123', ['10', '100']) === '10' && dono('100000123', ['10', '100']) === '100' && dono('1045000160', ['79', '1045']) === '1045', 'dono do pedido: formatos com 5 ou 7 digitos e codigos parecidos (10 x 100) resolvidos pelo codigo conhecido mais longo');
    ok(ehDono('60000403', 60) && ehDono('177000874', '177') && ehDono('1043000083', 1043), 'pedido do proprio RCA (RCA + 6 digitos) e reconhecido');
    ok(!ehDono('1043000083', 60) && !ehDono('60000403', 6) && !ehDono('60000403', 600) && !ehDono('', 60) && !ehDono(null, 60) && !ehDono('60000403', ''), 'pedido de outro vendedor (caso Twix do TPH 60) e prefixo parecido NAO sao reconhecidos');
    ok(eng.includes('PEDIDOS_APURADOS.has(numPed)') && eng.includes('donosPorCodigo.get(codDono)') && eng.includes("lerSite('/api/pedidos-dia?dia=' + dataRef)") && eng.includes("lerSite('/api/brasileirao-lances?dia=' + dataRef)") && !eng.includes('/api/rca/historico-cliente/${c.id_cliente}?filial=${fKey}'), 'cortes/bloqueados: cada pedido contado UMA vez (por numero), no vendedor dono; cortes, bloqueados, inativos e recorrencia vem da BASE (sem historico-cliente no CEVEN na hora do envio)');
  }
}

// ---------------------------------------------------------------- 8g. Vigia dos disparos de WhatsApp
secao('8g. Vigia dos disparos: refaz so o que nao comecou (caso das 17h de 05/10/2026), nunca duplica');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_vigia_disparos.mjs')).href)).default;
  await t(ok, RAIZ);
  ok(ler('worker-cron/src/index.js').includes('vigiarDisparos(env)') && ler('public/matrizapp.html').includes('faixa-disparo') && existsSync(join(RAIZ, 'functions', 'api', 'disparo-status.js')), 'worker chama o vigia a cada 2 min e a Matriz tem a faixa vermelha de aviso');
}

// ---------------------------------------------------------------- 8h. Supervisores: botao na Matriz, formato da filial com fotos, painel da semana
secao('8h. Supervisores: botao na Matriz, cards com fotos e painel gerencial da semana (fez / nao fez)');
{
  const mz = ler('public/matrizapp.html'), tv = ler('public/tvapp.html'), an = ler('public/animacoes/tv-animacoes.js'), se = ler('functions/api/tv-supervisores-semana.js'), su = ler('functions/api/tv-supervisores.js');
  ok(mz.includes('id="bsup"') && mz.includes('SUP_MANUAL') && mz.includes('renderSupFormatoFilial') && mz.includes('supSemanaHtml'), 'Matriz tem o botao Supervisores, que mostra o formato da filial (cards com fotos) e a semana');
  ok(tv.includes('supSemanaHtml') && tv.includes('/api/tv-supervisores-semana'), 'TV da filial mostra o painel gerencial da semana abaixo dos supervisores');
  ok(an.includes('window.supCardsHtml') && an.includes('window.supSemanaHtml') && an.includes('NÃO FEZ') && an.includes('PENDENTE'), 'modulo unico: cards com fotos + tabela FEZ / PARCIAL / NAO FEZ; o dia de hoje sem nada e PENDENTE (nao punido)');
  ok(se.includes('NAO_SUPERVISORES') && su.includes('NAO_SUPERVISORES') && se.includes('porDia') && se.includes('feriado'), 'endpoints tiram os nao-supervisores (decisao 04/10), usam o porDia do CEVEN e marcam feriado');
  ok(se.includes('tokenAdmin(env)') && ler('functions/_lib/supervisores_coleta.js').includes('tokenAdmin(env)') && su.includes('lerSupervisoresDia') && ler('functions/_lib/ceven_admin_token.js').includes('ceven_admin_token') && ler('functions/_lib/ceven_admin_token.js').includes('emAndamento'), 'endpoints de supervisores usam o token de admin COMPARTILHADO (D1 + memoria, 1 login para todas as copias, nova tentativa)');
  ok(tv.includes('semProximaTentativa') && tv.includes('Nova tentativa em até 5 minutos'), 'TV da filial evita repetição imediata do endpoint semanal após falha e informa nova tentativa');
}

// ---------------------------------------------------------------- 8i. Gol de cliente: so pedido de HOJE e dados reais (nada estimado)
secao('8i. Gol de cliente: so com pedido de hoje do vendedor; quinzenas e pedido com dados reais, sem estimativa');
{
  const tvv = ler('functions/api/tv-vendedor.js'), mz = ler('public/matrizapp.html'), tv = ler('public/tvapp.html'), cl = ler('functions/api/cron-lances.js');
  ok(tvv.includes('if (hoje && dataAtual !== hoje) return null') && tvv.includes('analisaPedido(resultados[i], catalogo, id, dataHojeBrasilia(), canalVend)'), 'gol de cliente so nasce de pedido DE HOJE (pedido antigo do cliente nao vira gol)');
  ok(!mz.includes('vFatTotal * 0.48') && !mz.includes('valor_ultima * 2') && mz.includes('golClienteLinhasHtml') && tv.includes('golClienteLinhasHtml'), 'popup nao estima mais as quinzenas (48%/52% e dobro da ultima compra foram removidos); usa os pedidos reais');
  ok(cl.includes('provaPedidoHoje(c)') && cl.includes('provaQuinzenas(c)') && tvv.includes('pedidoHoje') && tvv.includes('quinzenas'), 'prova do lance leva o numero, status e valor do pedido de hoje e os pedidos de cada quinzena');
  ok(mz.includes("const sairSup") && mz.includes('sairSup();'), 'botao Painel sai do modo Supervisores');
}

// ---------------------------------------------------------------- 8j. Madrugada: nenhum lance de ontem registrado como de hoje
secao('8j. Trava da madrugada: antes das 06h nao coleta nem grava lance (a meia-noite o CEVEN ainda serve o roteiro de ontem)');
{
  const cl = ler('functions/api/cron-lances.js'), tl = ler('functions/api/tv-lances.js');
  ok(cl.includes('MADRUGADA_SEM_COLETA') && cl.includes('t.h < 6'), 'coletor de lances nao roda antes das 06h');
  ok(tl.includes("String(hora) < '06:00:00'") && tl.includes("ignorado: 'madrugada'"), 'gravacao de lances (TV/Matriz) tambem ignora a madrugada');
}

// ---------------------------------------------------------------- 8k. Supervisores: filtro, trava e painel fixo no topo; nada inventado
secao('8k. Supervisores com filtro/trava e painel gerencial fixo no topo; sem preco inventado nos cortes');
{
  const mz = ler('public/matrizapp.html'), tv = ler('public/tvapp.html'), eng = ler('pipeline/ceven_unified_engine.js');
  ok(mz.includes('supFiltro') && mz.includes('supTravar') && mz.includes('supSoPend') && mz.includes("'TODAS'") && mz.includes('position:sticky'), 'Matriz: filtro por filial/todas, trava do giro, so pendentes e painel gerencial fixo no topo');
  ok(tv.includes('topoSem') && tv.includes('position:sticky'), 'TV da filial: painel gerencial fixo no topo');
  ok(!eng.includes('it.preco || 15') && eng.includes('vl_perdido_logistica'), 'cortes: sem preco padrao de R$ 15 inventado; usa o valor perdido real do CEVEN');
}

// ---------------------------------------------------------------- 8l. Paineis escolhiveis (vermelhos/amarelos...), gabarito e tela responsiva
secao('8l. Paineis escolhidos pelo gestor (cartoes vermelhos/amarelos), aba Gabarito e Brasileirao responsivo');
{
  const mz = ler('public/matrizapp.html'), tv = ler('public/tvapp.html'), an = ler('public/animacoes/tv-animacoes.js'), br = ler('public/brasileirao.html');
  ok(an.includes('PAINEIS_OPCOES') && an.includes('Cartões vermelhos de hoje') && an.includes('Cartões amarelos de hoje') && an.includes('painelLancesBlocoHtml'), 'opcoes de painel incluem cartoes vermelhos e amarelos, gols, defesas, impedimentos e gol contra');
  ok(mz.includes('painelSlotSet') && mz.includes('PNL_HTML') && mz.includes('painelComSeletor(i, id,'), 'Matriz: cada quadro do Painel Nacional tem seletor e so redesenha quando muda');
  ok(tv.includes('painelSlotSet') && tv.includes('PNL_CACHE') && tv.includes('BUFP'), 'TV da filial: cada quadro do Painel tem seletor');
  ok(!br.includes('max-width: 1500px;') && br.includes('tab-gabarito') && br.includes('carregarGabarito') && br.includes("switchTab('gabarito')"), 'Brasileirao: largura responsiva e aba Gabarito do Dia ao lado de Lances do Dia');
}

// ---------------------------------------------------------------- 8m. Tela exclusiva dos supervisores + tabelas que nao cortam
secao('8m. Tela exclusiva /supervisores (compromisso, RET, semana) e tabelas do Brasileirao sem corte lateral');
{
  const su = ler('public/supervisores.html'), br = ler('public/brasileirao.html');
  ok(su.includes('/api/tv-supervisores-semana') && su.includes('/api/tv-supervisores?filial=') && su.includes('supCardsHtml') && su.includes('supSemanaHtml') && su.includes('position:sticky'), 'pagina /supervisores: cards do dia com fotos + painel da semana fixo no topo, tudo do CEVEN');
  ok(su.includes('fFilial') && su.includes('fBusca') && su.includes('bPend') && su.includes('bPrev'), 'pagina /supervisores: filtro por filial, busca por nome, so pendentes e navegacao de semana');
  ok(br.includes('#tab-gabarito .tb-league td { white-space: normal') && br.includes('href="/supervisores"'), 'Brasileirao: gabarito e lances quebram linha (nao cortam os pontos) e tem atalho para /supervisores');
}

// ---------------------------------------------------------------- 8n. Popup compacto
secao('8n. Popup de decisao compacto: campos curtos lado a lado, texto longo em linha inteira, nunca maior que a tela');
{
  const tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), an = ler('public/animacoes/tv-animacoes.js');
  ok([tv, mz].every(h => h.includes('POPUP "DECISAO DO VAR" v2') && h.includes('max-height:94vh') && h.includes('compactaDecHtml(dec)')), 'TV da filial e Matriz: popup em 3 colunas, limitado a 94% da altura da tela');
  ok(an.includes('window.compactaDecHtml') && !mz.includes('<b>CLIENTE</b><span>${esc(cObj.nome)}'), 'campos de texto longo ocupam a linha inteira; o gol nao repete cliente nem valor');
}

// ---------------------------------------------------------------- 8o. Regras de 06/10/2026: amarelo 10h, vermelho 11h, penalti -4
secao('8o. Regras novas: amarelo as 10h (sem pedido e/ou sem visita), vermelho de abandono as 11h, penalti -4 a partir de 06/10');
{
  const cl = ler('functions/api/cron-lances.js'), bl = ler('functions/api/brasileirao-lances.js'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), cj = JSON.parse(ler('config/pontuacao_brasileirao.json')), pj = JSON.parse(ler('public/pontuacao_brasileirao.json')), br = ler('public/brasileirao.html');
  ok(cl.includes('limAmarelo = v.fuso1h ? 11 : 10, limVermelho = v.fuso1h ? 12 : 11') && cl.includes('t.h < 19 && v.feitas === 0 /* AMARELO SO POR FALTA DE CHECK-IN') && !cl.includes('v.feitas === 0 || (!(v.dig > 0)') && cl.includes('t.h >= limVermelho') && cl.includes('chave: `vis11|${v.id}`') && cl.includes('v.feitas === 0) {'), 'coletor: amarelo as 10h SO sem check-in (desde 19/10/2026), vermelho de abandono as 11h (12h no fuso)');
  ok([tv, mz].every(h => h.includes("subtipo: v.feitas === 0 ? 'sem_checkin' : 'sem_venda'") && h.includes('limVerm = limiteHora + 1') && h.includes('-4 PONTOS NA LIGA')), 'TV e Matriz: mesma regra nos popups e penalti -4 no selo');
  ok(cj.pontos_por_lance.penalti_estoque.pontos === -4 && cj.pontos_por_lance.penalti_fechado.pontos === -4 && pj.pontos_por_lance.penalti_estoque.pontos === -4 && /11h00/.test(cj.pontos_por_lance.visita10.motivo) && /NENHUM check-in/.test(cj.pontos_por_lance.amarelo.motivo) && /NENHUM check-in/.test(pj.pontos_por_lance.amarelo.motivo), 'regulamento (config e copia publica): penalti -4, abandono 11h, amarelo com sem-visita/check-in');
  ok(bl.includes("dia >= '2026-10-06'") && bl.includes('pontos: -4'), 'endpoint: penalti vale -4 so a partir de 06/10/2026 (dias anteriores continuam -6)');
  ok(br.includes('table-layout: fixed') && !br.includes('clientes recuperados') && br.includes('@media (max-width: 1560px)') && br.includes('/api/version'), 'Brasileirao: tabelas cabem na tela (sem rolagem lateral), cabecalhos Super Pedidos/Inativos explicados, recarrega com versao nova');
}

// ---------------------------------------------------------------- 8p. Lances com horario, painel travado no topo, lance de hoje de verdade
secao('8p. Horarios dos lances (acrescimos 16h30-18h00), amarelos agrupados, painel com menu no cabecalho, TV sem lance de madrugada');
{
  const cl = ler('functions/api/cron-lances.js'), tl = ler('functions/api/tv-lances.js'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), an = ler('public/animacoes/tv-animacoes.js'), br = ler('public/brasileirao.html');
  ok(cl.includes('acrIni = (v.fuso1h ? 17 : 16) * 60 + 30, acrFim = (v.fuso1h ? 19 : 18) * 60') && [tv, mz].every(h => h.includes('ultimoCheckin.horaMin >= acrIni && ultimoCheckin.horaMin <= acrFim')), 'Gol nos Acrescimos: check-in so entre 16h30 e 18h00 (17h30 e 19h00 no fuso); depois nao e aceito (coletor, TV e Matriz)');
  ok(tl.includes("String(r.hora_sp || '') >= '06:00:00'") && tl.includes('lances_excluidos_liga') && tv.includes('ceven_tv_log2_') && mz.includes('ceven_mtz_log2_'), 'TV e Matriz so mostram lance de hoje de verdade: sem madrugada repetida e sem lance tirado da liga; log local do navegador renovado');
  ok([tv, mz].every(h => h.includes("tipo: 'amarelos'") && h.includes('CARTÕES AMARELOS')), 'cartoes amarelos aparecem em UM popup com a lista (nao 1 popup por vendedor)');
  ok(an.includes('painelComSeletor') && an.includes("replace('<b>', sel + '<b>')"), 'menu do painel fica no cabecalho do quadro (fixo no topo), ao lado do titulo');
  ok(!br.includes('Gerente Regional') && [tv, mz].every(h => h.includes('dias sem compra</span>')), 'sem "Gerente Regional"; detalhe do penalti mostra a hora e os dias sem compra');
}

// ---------------------------------------------------------------- 8q. Responsividade
secao('8q. Responsividade: abas e rodapes quebram linha, tabelas encolhem, sem colunas cortadas');
{
  const br = ler('public/brasileirao.html'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), ex = ler('desligados/tv_executiva.html'), dv = ler('public/divergencias.html'), ge = ler('public/gestao-equipe.html');
  ok(br.includes('.nav-tabs { flex-wrap: wrap; overflow-x: visible') && br.includes('@media (max-width: 1360px)') && br.includes('@media (max-width: 700px)') && !br.includes('${f.super_pedidos}') && !br.includes('${v.inativos_resgatados}'), 'Brasileirao: abas quebram linha, tabelas encolhem e escondem colunas secundarias em tela estreita; Super Pedido/Inativos removidos');
  ok([tv, mz].every(h => h.includes('#ctl { display: flex; flex-wrap: wrap') && h.includes('footer { flex-wrap: wrap')), 'TV da filial e Matriz: rodape com botoes que quebram linha (nada cortado)');
  ok(ex.includes('header { height: auto !important') && dv.includes('clamp(5px,.6vw,8px)') && ge.includes('white-space: normal !important'), 'Executiva, Divergencias e Gestao de Equipe: cabecalho/tabelas fluidos');
}

// ---------------------------------------------------------------- 8r. Goleada comprovada, aviso dos cartoes por horario, texto do regulamento
secao('8r. Goleada so com clientes comprovados na rota; aviso unico dos cartoes de 10h/11h vindos do servidor; regulamento sem justificativa literal');
{
  const cl = ler('functions/api/cron-lances.js'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), an = ler('public/animacoes/tv-animacoes.js'), cj = JSON.parse(ler('config/pontuacao_brasileirao.json'));
  ok(cl.includes('(v.comVenda || 0) >= 10') && !cl.includes('(v.pos || 0) >= 10') && tv.includes('(v.comVenda || 0) >= 10') && mz.includes('(v.comVenda || 0) >= 10'), 'Goleada: 10 clientes positivados COMPROVADOS na rota (pedidos nao provam clientes: MCD 420 tinha 12 pedidos e 0 clientes na rota)');
  ok(an.includes('window.cartoesDoServidor') && tv.includes('cartoesDoServidor(d.lances') && mz.includes('cartoesDoServidor(d.lances'), 'cartoes de 10h (amarelo) e 11h (vermelho) avisam a partir do que o servidor registrou, 1 vez por dia em cada navegador');
  ok(!/ninguém trabalha/.test(cj.pontos_por_lance.gol_acrescimos.motivo) && /18h00/.test(cj.pontos_por_lance.gol_acrescimos.motivo), 'regulamento do Gol nos Acrescimos sem a justificativa interna');
}

// ---------------------------------------------------------------- 8s. Arvore viva do CEVEN (supervisor muda todo dia)
secao('8s. Arvore viva do CEVEN: supervisor vem do CEVEN de hoje (Gestao nao sobrescreve), TV e WhatsApp');
{
  const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_arvore.mjs')).href)).default;
  await t(ok, RAIZ);
  const eng = ler('pipeline/ceven_unified_engine.js'), tm = ler('functions/api/tv-mostra.js'), cl = ler('functions/api/cron-lances.js');
  ok(!eng.includes('val.supNome = supNovo') && eng.includes('SUPERVISOR = ARVORE VIVA DO CEVEN'), 'motor do WhatsApp nao troca mais o supervisor do CEVEN pelo nome da Gestao de Equipe');
  ok(!tm.includes('aplicaArvore(env, corpo)') && tm.includes('gerot_vendedor_mes') && cl.includes('garanteArvore(env, 45)'), 'tv-mostra mantem supervisor soberano da Gestao de Equipe e enriquece sup_cod/universo pelo GEROT');
}

// ---------------------------------------------------------------- 8t. Divergencias da arvore viva
secao('8t. /divergencias lista: vendedores novos da arvore, supervisor trocado pelo CEVEN e so na Gestao');
{
  const api = ler('functions/api/divergencias.js'), pg = ler('public/divergencias.html');
  ok(api.includes('aplicaArvore(env, cop)') && api.includes('supervisor_mudou') && api.includes('so_gestao') && api.includes('arvore,'), 'endpoint de divergencias devolve a arvore: novos, supervisor trocado e so na Gestao');
  ok(pg.indexOf('const ar = d.arvore') > 0 && pg.indexOf('const ar = d.arvore') < pg.indexOf('(ar.novos'), 'divergencias: a variavel da arvore e criada antes de ser usada (erro "Cannot access ar before initialization" de 06/10)');
  ok(pg.includes('0. Árvore do CEVEN: vendedores NOVOS') && pg.includes('0.1 Árvore do CEVEN: supervisor trocado') && pg.includes('0.2 Só na Gestão de Equipe'), 'pagina /divergencias mostra as 3 secoes novas no topo');
}

// ---------------------------------------------------------------- 8u. Nome do vendedor e do estabelecimento em destaque no popup
secao('8u. Popup: vendedor e estabelecimento com nome grande');
{
  const tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), an = ler('public/animacoes/tv-animacoes.js');
  ok([tv, mz].every(h => h.includes('.ln.vend>span{font-size:clamp(26px') && h.includes('.ln.est>span') && h.includes('ln w est') && h.includes('ln hot why') && h.includes('POR QUE É PÊNALTI') && h.includes('porqueHtml(it)')) && an.includes("' vend'"), 'vendedor sobe logo abaixo dos pontos em nome grande; no penalti o MOTIVO (por que e penalti) e o destaque grande e os clientes vem abaixo com os dias sem compra');
}

// ---------------------------------------------------------------- 8v. Nivel (bronze a platina) em TODOS os gols
secao('8v. Nivel do gol vale para TODOS os gols (menos Campeao da Rodada); sem "Regional"');
{
  const cl = ler('functions/api/cron-lances.js'), tvv = ler('functions/api/tv-vendedor.js'), tl = ler('functions/api/tv-lances.js'), tv = ler('public/tvapp.html'), mz = ler('public/matrizapp.html'), br = ler('public/brasileirao.html'), cj = ler('config/pontuacao_brasileirao.json');
  const gols = ['gol_super', 'gol_relampago', 'gol_acrescimos', 'gol_hattrick', 'gol_meta1t', 'gol_conversao', 'gol_goleada'];
  const linhasCl = cl.split(String.fromCharCode(10));
  const semNivel = gols.filter(g => !linhasCl.some(l => l.includes('chave: `' + g + '|') && l.includes('comQ(v,')));
  ok(semNivel.length === 0 && !linhasCl.some(l => l.includes('gol_campeao') && l.includes('comQ(v,')), 'coletor: todos os gols do dia levam o nivel pelas industrias de todos os pedidos do vendedor (Campeao da Rodada fica de fora)' + (semNivel.length ? ' - faltam: ' + semNivel.join(',') : ''));
  ok(tvv.includes('industrias_dia') && cl.includes('industriasDia') && tl.includes("NOT LIKE '%[QUALIF:%'") && tl.includes('txt(l.obs, 700)'), 'industrias do dia chegam do tv-vendedor; o gol de hoje ja gravado recebe o nivel; obs cabe o texto completo');
  ok([tv, mz].every(h => h.includes('subDia = [') && h.includes('industrias_dia')), 'popup da TV e da Matriz mostra o nivel em todos os gols');
  ok(!br.includes('Gerências Regionais') && !cj.includes('Gerente Regional'), 'sem "Regional" no Brasileirao e no regulamento (gerencia e gerencia)');
}

// ---------------------------------------------------------------- 9. prospects do Data Lake (aciona, espera, busca de novo)
secao('9. Prospects do Data Lake: aciona, espera 1 minuto e busca de novo');
{
  const r = spawnSync('python', [join(RAIZ, 'testes', 't_prospects.py')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (semPython(r)) {
    console.log('  pulado - Python nao encontrado neste computador');
  } else {
    (r.stdout || '').split('\n').filter(l => /^\s+(ok|FALHOU)/.test(l)).forEach(l => ok(/ok\s+-/.test(l), l.replace(/^\s+(ok|FALHOU)\s+-\s+/, '')));
    ok(r.status === 0, 'teste do extrator de prospects terminou sem erro');
  }
}

secao('8d. Lances na tela: o que o coletor registrou nos ultimos 12 min tambem apita; depois das 16h o VAR acelera');
for (const arq of ['public/tvapp.html', 'public/matrizapp.html']) {
  const t = ler(arq);
  ok(t.includes('const RECENTES = new Set()') && t.includes('ehRecente') && t.includes('RECENTES.has(a.key)') && t.includes('EXIB.add(a.key)') && t.includes('ANTES de dar o lance como visto'), arq + ': lance registrado pelo coletor nos ultimos 12 min entra na fila do VAR (a tela nao fica muda)');
  ok(t.includes('(sp().h >= 15 ? 90 : 180)') && t.includes('(sp().h >= 15 ? 40 : 20)') && t.includes('varGapS()') && t.includes('varMaxH()'), arq + ': depois das 15h o VAR roda a cada 90 s e ate 40 por hora');
  ok(t.includes('const ehBomLance') && t.includes('podeVAR(ESPERA.some(ehBomLance), ESPERA.some(ehMarcaPropria))') && t.includes('ESPERA.splice(iBom, 1)[0]') && t.includes('Math.min(varGapS(), sp().h >= 15 ? 30 : 40)') && t.includes('ruimLiberado()') && t.includes('10 * 60e3'), arq + ': gol, hat-trick e defesa saem sozinhos (nunca dentro de resumo), passam na frente e com intervalo de 30 s depois das 15h; lance ruim so em resumo e no maximo 1 a cada 10 min');
}

secao('8e. Liga cravada: regras congeladas por versao, fechamento do dia (19h30) e conferencia diaria contra o CEVEN');
{
  const cfgTxt = ler('config/pontuacao_brasileirao.json'); const cfg = JSON.parse(cfgTxt);
  const LOCK_HASH = 'eb28c0e3c196eb590748446dc18731eb100d3f4dd5ff310ae9532ec79fffda75'; // sha256 do regulamento na versao 2026-11-28.1 (28/11/2026: + gol_acao — Acoes Especiais / Goleada Relampago). Antes, 2026-11-23.1: gol_meta1t diaria, super pedido pelo Winthor/GEROT, TOPEI SKU 9169 na marca propria e pedido <10h/<11h livra cartao. Antes, 2026-10-19.2 (19/10/2026): motivos de devolucao do Gol Contra e do Vermelho escritos com o texto exato do CEVEN. Antes, 2026-10-19.1: amarelo e vermelho de abandono so por falta de CHECK-IN (pedido de manha nao e mais cobrado). Antes, 2026-10-15.1: AS com devolucao 1 por cliente por dia, semana em andamento = J e semanas de trabalho a partir de nov/2026; desempate do Varejo escrito como o sistema calcula
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update(JSON.stringify(cfg)).digest('hex');
  const lib = ler('functions/_lib/liga_fechamento.js');
  ok(lib.includes("REGRAS_VERSAO = '" + cfg.versao_regras + "'") && JSON.parse(ler('public/pontuacao_brasileirao.json')).versao_regras === cfg.versao_regras, 'versao das regras: config (' + cfg.versao_regras + '), copia publica (a que aparece no regulamento) e liga_fechamento.js dizem a mesma versao');
  ok(hash === LOCK_HASH, 'REGRAS CONGELADAS: o regulamento (config/pontuacao_brasileirao.json) nao mudou desde a versao ' + cfg.versao_regras + '. Se mudou de proposito: suba versao_regras e REGRAS_VERSAO, atualize LOCK_HASH aqui e avise os gerentes (hash atual ' + hash + ')');
  ok(lib.includes('t.min >= 22 * 60') && lib.includes('INSERT OR IGNORE INTO liga_fechamento') && lib.indexOf('INSERT OR IGNORE INTO liga_dia_fechado') < lib.indexOf('INSERT OR IGNORE INTO liga_fechamento'), 'fechamento: so depois das 22h, grava as linhas ANTES do cabecalho e nunca sobrescreve dia ja fechado');
  const bl = ler('functions/api/brasileirao-lances.js');
  ok(bl.includes('lerDiaFechado(env, dia, filial)') && bl.includes("ao_vivo') !== '1'"), 'endpoint da liga devolve o dia FECHADO sem recalcular (so o fechamento usa ao_vivo=1)');
  const cr = ler('functions/api/cron-lances.js');
  ok(cr.includes('cron-fechamento-dia') && cr.includes('cron-conferencia-dia?rodar=1') && cr.includes('t.agoraMin >= 22 * 60 ||') && cr.includes('t.agoraMin >= 22 * 60 + 5'), 'coletor chama o fechamento depois das 22h (e pela manha, se perdeu) e a conferencia depois das 22h05');
  const cf = ler('functions/api/cron-conferencia-dia.js');
  ok(cf.includes('const FATIA = 60, CONC = 6') && cf.includes('/api/rca/produtividade') && cf.includes('/api/rca/devolucoes') && !/method:\s*['"]POST/.test(cf), 'conferencia: so leitura do CEVEN, 6 chamadas simultaneas no maximo, fatias de 60 vendedores');
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_fechamento.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_auditoria.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_notificacao.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_notif_supervisores.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_fila_var.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_liga_as.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_canal.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_canal_ceven.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_bola_cheia.mjs')).href)).default; await t(ok); }
  { const t = (await import(pathToFileURL(join(RAIZ, 'testes', 't_fonte_base.mjs')).href)).default; await t(ok, RAIZ); }
  { const tv = ler('functions/api/tv-vendedor.js'); ok(tv.includes('data_visita') && tv.includes('rotaAntiga') && tv.includes("hm < '10:00'") && tv.includes('saida.rota_antiga'), 'tv-vendedor: roteiro de OUTRO dia ou com check-in no futuro e descartado (nenhum lance de ontem nasce hoje de manha)'); }
  ok(ler('functions/api/tv-lances.js').includes('length(obs) <= 3'), 'lance gravado pela TV com obs so de sigla (sem prova) recebe a prova do coletor depois');
  const fe = ler('functions/api/cron-fechamento-dia.js');
  ok(fe.includes("DIA_INICIAL = '2026-10-06'") && fe.includes('manual'), 'fechamento automatico so de 06/10/2026 em diante; dias anteriores so de proposito (manual=1)');
}

secao('8f. Score de desempenho da Matriz: 0 a 100, nunca negativo, lider = 100');
{
  const t = ler('public/matrizapp.html');
  const ini = t.indexOf('const SCORE_PESOS'), fim = t.indexOf('const METRICA_FILIAL');
  const fn = new Function(t.slice(ini, fim) + '; return scoresRelativos;')();
  const mk = (sig, pctFat, pctPos, gols, pen, nZer, n, campo) => ({ sig, tem: true, pctFat, pctPos, gols, pen, nZer, n, campo: new Array(campo).fill(0) });
  // numeros parecidos com os de 06/10/2026 (TCA e TCG tinham score NEGATIVO na formula antiga)
  const stats = [mk('TBL', 9.6, 11.5, 11, 19, 3, 33, 30), mk('TPH', 14, 12.4, 11, 41, 7, 88, 62), mk('TCG', 1.1, 0.7, 4, 2, 6, 20, 15), mk('TCA', 3.1, 7, 7, 15, 12, 28, 25), mk('API', 5.3, 7.6, 14, 4, 2, 30, 28)];
  const r = fn(stats);
  const v = Object.values(r);
  ok(v.every(x => x >= 0 && x <= 100), 'score de todas as filiais fica entre 0 e 100 (nenhum negativo): ' + JSON.stringify(r));
  ok(Math.max(...v) === 100, 'o lider vale exatamente 100');
  ok(r.TCG < r.TBL && r.TCA < r.API, 'quem tem menos resultado e mais perda fica abaixo (ordem faz sentido)');
  ok(JSON.stringify(fn([mk('A', 0, 0, 0, 0, 0, 10, 8), mk('B', 0, 0, 0, 0, 0, 10, 8)])) === '{"A":100,"B":100}', 'sem nenhum dado nao inventa diferenca: todas empatam em 100');
}

secao('9. Representante LIBERADO (juridico, Vitorio 13/10/2026: "tudo, inclusive WhatsApp... respeitar varejo e AS"): cobrado igual ao CLT; promotor segue fora de tudo');
{
  const { participa, ehRepresentante, setSemParticipacao } = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'participacao.js')).href);
  const rep = { rca: 1, mostra: true, vinculo: 'REPRESENTANTE' }, clt = { rca: 2, mostra: true }, oculto = { rca: 3, mostra: false }, pro = { rca: 4, mostra: true, vinculo: 'PROMOTOR' };
  ok(ehRepresentante(rep) && !ehRepresentante(clt), 'vinculo REPRESENTANTE e reconhecido (e ausente = CLT)');
  ok(['painel', 'meta_e_vendas', 'lances', 'cartoes_penaltis', 'zerados', 'liga', 'incentivo', 'whatsapp', 'ronda'].every((f) => participa(rep, f)), 'representante participa de TUDO (lances, cartoes, Liga, incentivo, zerados, WhatsApp, ronda)');
  ok(['painel', 'lances', 'liga', 'whatsapp'].every((f) => !participa(pro, f)), 'promotor continua fora de tudo');
  ok(['lances', 'liga', 'incentivo', 'whatsapp', 'zerados'].every((f) => participa(clt, f)), 'CLT participa de tudo');
  ok(!participa(oculto, 'liga') && participa(oculto, 'meta_e_vendas'), 'oculto (mostra=false) segue so somando nos totais');
  ok(!participa({ ...rep, participa: { liga: false } }, 'liga') && !participa({ ...clt, participa: { liga: false } }, 'liga'), 'excecao individual da Gestao (flag desligada) continua valendo');
  const set = setSemParticipacao({ filiais: { TBL: [rep, clt, oculto] } }, 'liga');
  ok(!set.has('TBL|1') && !set.has('TBL|2') && set.has('TBL|3'), 'setSemParticipacao devolve so o oculto; representante e CLT entram');
  ok(!ler('functions/api/cron-lances.js').includes('ehRepresentante(v2) ||'), 'coletor de lances busca o representante');
  ok(!/_vinc\.startswith\('REP'\) or/.test(ler('scratch/build_brasileirao_dataset.py')) && !/_v\.startswith\('REP'\) or/.test(ler('scratch/build_brasileirao_dataset.py')), 'gerador da Liga nao exclui nem aborta por representante (canal AS/VAREJO de cada um decide a liga)');
  ok(ler('pipeline/ceven_unified_engine.js').includes("const repSemCobranca = !!(r.participa && r.participa.whatsapp === false)"), 'WhatsApp: representante entra na cobranca; so a flag whatsapp=false tira');
  ok(!ler('public/tvapp.html').includes("toUpperCase().startsWith('REP') || (r.participa"), 'TV da filial: representante entra na ronda e nos alertas');
  ok(ler('public/gestao-equipe.html').includes('definirVinculo') && ler('public/gestao-equipe.html').includes('filtro-vinculo'), 'Gestao de Equipe: coluna Vinculo/Participa e filtro');
}

secao('9b. Feriado nao conta para a Liga (Vitorio, 13/10/2026): coletor e TVs nao gravam lance em feriado');
{
  const { ehFeriado } = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'feriados.js')).href);
  ok(ehFeriado('2026-10-12') && ehFeriado('2026-11-02') && !ehFeriado('2026-10-13'), 'lista de feriados: 12/10 e 02/11 sao feriado, 13/10 nao');
  ok(ler('functions/api/cron-lances.js').includes("FERIADO_SEM_LANCE") && ler('functions/api/tv-lances.js').includes("ignorado: 'feriado'"), 'coletor e gravacao das TVs param em feriado');
}

secao('9c. Semanas do AS por semana de trabalho (Vitorio, 15/10/2026; vale ja desde o inicio da liga)');
{
  const L = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'liga_as.js')).href);
  const nov = L.semanasAS('2026-11'), mar = L.semanasAS('2027-03'), set = L.semanasAS('2027-09');
  ok(nov.length === 4 && nov.map((w) => w.dias_uteis).join() === '4,5,4,6' && nov[3].fimDoMes, 'nov/2026: 4 semanas (4,5,4,6 dias uteis); a segunda 30 se junta a ultima');
  ok(L.AS_FASES.map((f) => f.ate + ':' + f.meta + ':' + f.pontos).join() === '7:20:10,14:40:20,20:60:30,31:110:40', 'faseamento INEGOCIAVEL: 20% ate o dia 7, 40% ate o 14, 60% ate o 20, 110% no fim = 10/20/30/40');
  ok(mar[mar.length - 1].de === 22 && mar[mar.length - 1].dias_uteis === 7 && mar[mar.length - 1].vitoria_acima_de === 14, 'mes que fecha numa quarta (mar/2027): seg-qua 29-31 se junta a semana anterior (22-31, 7 dias uteis com a Sexta Santa, vitoria acima de 14)');
  ok(set[0].de === 1 && set[0].ate === 12 && set[0].dias_uteis === 7, 'mes que comeca numa quarta (set/2027): qua-sex 1-3 se junta a semana seguinte (1-12, 7 dias uteis com o 7 de setembro)');
  ok([nov, mar, set, L.semanasAS('2026-12')].every((ws) => ws.every((w) => w.dias_uteis >= 4)), 'nenhuma semana do AS fica com 3 dias uteis ou menos');
  const out = L.semanasAS('2026-10');
  ok(L.usaSemanasNovas('2026-10') && out.length === 4 && out[1].dias[0] === '2026-10-13' && out[1].fim_util === '2026-10-16' && out[1].vitoria_acima_de === 8, 'vale ja em outubro/2026 (Vitorio: coloca valendo essa semana): semana 2 = 13 a 16/10, a 1a da liga, vitoria acima de 8');
}

secao('9d. WhatsApp: TRAVA DE COMPLETUDE (Vitorio, 15/10/2026: "jamais mande sem todos os dados... rode ate finalizar")');
{
  const e = ler('pipeline/ceven_unified_engine.js'), fb = ler('pipeline/fonte_base.js');
  ok(e.includes('async function coletarVendasCompleto') && e.includes('FALHAS_COLETA === 0') && e.includes('await coletarVendasCompleto(repsMap, dataHoje)'), 'vendas e zerados: a coleta inteira roda de novo ate sair com ZERO falhas');
  ok(e.includes('Envio das ${hora} SEGURADO') && e.includes('process.exit(1)'), 'passou do prazo sem completar: NAO envia aos gerentes, avisa o Vitorio e o ciclo nao fica marcado como disparado');
  ok(!/catch \(e\) \{\}/.test(e.slice(e.indexOf('async function coletarVendasEZerados('), e.indexOf('async function coletarVendasEZerados(') + 12000)), 'nenhuma falha da apuracao de vendas e engolida em silencio (inativos, recorrencia, cortes, bloqueados)');
  ok(e.includes('async function ateCompletar') && e.includes("ateCompletar('Abertura'") && e.includes("ateCompletar('Alerta de Risco'") && e.includes("ateCompletar('Gestão de Campo'") && !e.includes('DADOS INCOMPLETOS — NÃO ENCAMINHAR'), 'TODOS os envios (abertura, alerta de risco, gestao de campo, vendas) repetem a coleta ate completar, sem prazo; nunca sai com faixa de dados incompletos');
  ok(fb.includes('function lerBaseReserva') && e.includes('fonteBase.lerBaseReserva(url)') && e.includes("retry-after"), 'CEVEN recusou (429): usa o dado real da base do dia e respeita o Retry-After; nunca zero');
}

secao('10. Painel /saude (sala de controle) e telemetria da coleta');
{
  const sa = ler('functions/api/saude.js'), vc = ler('functions/api/cron-varredura-central.js'), h = ler('public/saude.html');
  ok(sa.includes("'critico'") && sa.includes('sondaCeven') && sa.includes('r429_60min') && sa.includes('fora_da_gestao_com_meta'), '/api/saude calcula semaforo, sonda ao CEVEN, 429 e RCAs fora da Gestao');
  ok(!/\.run\(\)/.test(sa) && !/\bINSERT\b|\bUPDATE\b|\bDELETE\b/.test(sa), '/api/saude e so leitura (nao grava nada)');
  ok(vc.includes('saude_coleta') && vc.includes('registraTick'), 'cada rodada da varredura grava a telemetria (chamadas, 429, 401, falhas)');
  ok(h.includes('/api/saude') && h.includes('setInterval(carregar, 15000)'), 'tela /saude le /api/saude a cada 15 s');
  const fm = ler('functions/api/cron-faturado-mes.js');
  ok(fm.includes('calculaResumoMes') && fm.includes('env.DB.batch(stmts)') && fm.includes('AGUARDANDO_LEITURA'), 'resumo do mes: usa a conta unica da base (todos os RCAs), grava numa transacao e nao publica com menos de 90% de leitura');
  { const rbm = ler('functions/_lib/resumo_base.js'), mm = ler('functions/api/metas-mes.js'), mx = ler('functions/api/mapa-executivo-live.js'), mzz = ler('public/matrizapp.html');
    ok(rbm.includes('ULTIMA') || rbm.includes('anterior'), 'conta unica: RCA sem leitura de hoje entra com a ultima leitura real, nunca fica de fora nem e estimado');
    ok(mm.includes('kpisMes') && !/FROM\s+resumo_executivo_live/.test(mm) && !mm.includes('calculaResumoMes'), 'metas-mes vem do GEROT da filial via fatos/kpisMes (nunca soma de vendedores nem copia recalculada; Vitorio 23/11/2026)');
    ok(mx.includes('calculaResumoMes') && mx.includes('mesFaturado = a.faturado'), 'campos do mes da Executiva/Matriz vem DIRETO da base');
    ok(!mzz.includes('foto ${hm}') && !mzz.includes('ainda sem leitura de hoje'), 'Matriz nao mostra aviso de leitura na tela (isso fica no /saude)'); }
}

secao('11. Concorrencia adaptativa da coleta (Frente B): reduz so com 429 alto, sobe devagar, nunca passa de 6 nem abaixo de 3');
{
  const { proximaConc, CONC_MIN, CONC_MAX } = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'concorrencia.js')).href);
  ok(CONC_MAX === 6 && CONC_MIN === 2, 'limites 2 a 6');
  ok(proximaConc({ conc: 4, chamadas: 20, r429: 10 }).conc === 4, 'pouca informacao (menos de 60 chamadas): nao muda');
  ok(proximaConc({ conc: 5, chamadas: 200, r429: 60 }).conc === 4, '30% de 429: reduz 1');
  ok(proximaConc({ conc: 4, chamadas: 200, r429: 20 }).conc === 4, '10% de 429 (o que se mediu em 12/10): mantem, a base fica completa');
  ok(proximaConc({ conc: 2, chamadas: 200, r429: 120 }).conc === 2, 'nunca abaixo do minimo (2)');
  let e = { conc: 4, calmos: 0 };
  for (let i = 0; i < 2; i++) e = proximaConc({ ...e, chamadas: 200, r429: 4 });
  ok(e.conc === 4 && e.calmos === 2, 'duas rodadas calmas ainda nao sobem');
  e = proximaConc({ ...e, chamadas: 200, r429: 4 });
  ok(e.conc === 5 && e.calmos === 0, 'a terceira rodada calma sobe 1');
  ok(proximaConc({ conc: 6, calmos: 5, chamadas: 200, r429: 0 }).conc === 6, 'nunca acima do teto de 6');
  ok(proximaConc({ conc: 4, calmos: 2, chamadas: 200, r429: 16 }).calmos === 0, '8% de 429: mantem e zera a contagem de calmos');
  ok(ler('functions/api/saude.js').includes('coleta_estado') && ler('public/saude.html').includes('Chamadas simult'), '/saude mostra a concorrencia atual');
  const vc = ler('functions/api/cron-varredura-central.js');
  ok(vc.indexOf('T.chamadas = T.ok = T.r429') > vc.indexOf('if (!slot) {'), 'contadores da telemetria so sao zerados depois de ter a trava (requisicao OCUPADO nao corrompe a rodada)');
}

secao('12. Liga sem representante/promotor (13/10/2026: 3 dos 4 AS de um supervisor eram representantes e disputavam a Liga)');
{
  const b = ler('scratch/build_brasileirao_dataset.py');
  ok(!b.includes("_v.startswith('REP') or") && b.includes('TRAVA:') && b.includes('sys.exit(1)') && b.includes("startswith('PROMO')"), 'gerador da Liga exclui promotor e ABORTA se algum entrar (representante liberado em 13/10/2026)');
  const d = JSON.parse(ler('public/dados_brasileirao.json'));
  ok(Array.isArray(d.vendedores) && d.vendedores.length > 0, 'dataset da Liga carregado');
}

secao('13. Sintaxe do JavaScript das paginas principais (o /saude ficou quebrado por um parenteses sobrando e nenhum teste pegou)');
{
  const vm = await import('node:vm');
  for (const pg of ['saude', 'brasileirao', 'matrizapp', 'tvapp', 'gestao-equipe', 'incentivo', 'tv_executiva']) {
    let okSint = true, msg = '';
    try {
      const html = ler('public/' + pg + '.html');
      const blocos = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((c) => c.trim());
      for (const b of blocos) { try { new vm.Script(b); } catch (e) { okSint = false; msg = e.message; break; } }
    } catch (e) { okSint = false; msg = 'nao li o arquivo: ' + e.message; }
    ok(okSint, 'public/' + pg + '.html: JavaScript sem erro de sintaxe' + (msg ? ' — ' + msg : ''));
  }
}

secao('15. Nenhuma mensagem do JOTA/WhatsApp leva link do site (Vitorio, 26/10/2026: "tire o link urgente de toda e qualquer msg")');
{
  const arqs = ['functions/api/whatsapp/bot.js', ...readdirSync(join(RAIZ, 'functions/_lib/jota/respostas')).map((n) => 'functions/_lib/jota/respostas/' + n)];
  const comLink = arqs.filter((a) => ler(a).split('\n').some((l) => /pages\.dev/.test(l) && !/figurinhas|fetch\(|api\(|BASE/.test(l)));
  ok(!comLink.length, 'sem link do site no texto das respostas' + (comLink.length ? ': ' + comLink.join(', ') : ''));
}

secao('16. Antiban (Vitorio, 09/11/2026, apos 2 banimentos): todo envio de WhatsApp passa por R.enviarTexto / R.enviarMidia (public/regras.js)');
{
  const lista = (dir) => { const out = []; const anda = (d) => { for (const n of readdirSync(join(RAIZ, d), { withFileTypes: true })) { const p = d + '/' + n.name; if (n.isDirectory()) { if (n.name !== 'node_modules') anda(p); } else if (/\.(m?js)$/.test(n.name)) out.push(p); } }; anda(dir); return out; };
  const arqs = [...lista('functions'), ...lista('pipeline'), 'analises/gerar_dados_mix.js', 'analises/guarda_custo.js', 'analises/guardar_visitas.js'].filter((a) => { try { ler(a); return true; } catch { return false; } });
  const fora = arqs.filter((a) => ler(a).split('\n').some((l) => /(R\.evolution\(|fetch\().*\/message\/send|greenapi|green-api|sendMessage\//i.test(l) && !/^\s*\/\//.test(l)));
  ok(!fora.length, 'nenhum envio direto a Evolution/Green-API fora de public/regras.js' + (fora.length ? ': ' + fora.join(', ') : ''));
  const R = ler('public/regras.js');
  ok(/presence: 'composing'/.test(R) && /linkPreview: false/.test(R) && /textoAntiban\(texto\)/.test(R), 'enviarTexto com digitando, hash unico e sem previa de link');
  const B = ler('functions/_lib/jota/base.js');
  ok(/await cotaEnvio\(env, so\(s\)\)/.test(B), 'enviar() do JOTA aplica o teto diario (40 pessoas / 300 mensagens iniciadas)');
  const lento = [...arqs, 'functions/api/whatsapp/bot.js'].filter((a) => /enviar|Whats/i.test(ler(a)) && /setTimeout\([^,]+,\s*(\d{3,5})\)/.test(ler(a)) && [...ler(a).matchAll(/(?:enviar\w*|Whats\w*)\([^)]*\)[^\n]*\n[^\n]*setTimeout\([^,]+,\s*(\d{3,5})\)/g)].some((m) => Number(m[1]) < 18000));
  ok(!lento.length, 'nenhuma espera fixa curta logo apos envio' + (lento.length ? ': ' + lento.join(', ') : ''));
}

secao('17. JOTA industria = GEROT (09/11/2026): perguntas reais do Rudinei em testes/gerot_industria.mjs');
{
  const r = spawnSync(process.execPath, [join(RAIZ, 'testes', 'gerot_industria.mjs')], { encoding: 'utf8' });
  ok(r.status === 0, (r.stdout || r.stderr || '').trim().split(/\r?\n/).filter((l) => /FALHOU|GEROT:/.test(l)).join(' | '));
}

secao('18. Pedido de acesso pela mensagem: so supervisor de verdade; vendedor nunca (09/11/2026)');
{
  const r = spawnSync(process.execPath, [join(RAIZ, 'testes', 'cadastro_supervisor.mjs')], { encoding: 'utf8' });
  ok(r.status === 0, (r.stdout || r.stderr || '').trim().split(/\r?\n/).filter((l) => /FALHOU|CADASTRO:/.test(l)).join(' | '));
}

secao('14. Base unica (26/10/2026): nenhum arquivo NOVO chamando o CEVEN e nenhum banco NOVO fora do D1 (scripts/mapa_dados.mjs)');
{
  const r = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'mapa_dados.mjs'), '--verificar'], { encoding: 'utf8' });
  ok(r.status === 0, (r.stdout || r.stderr || '').trim().split('\n').join(' | '));
  spawnSync(process.execPath, [join(RAIZ, 'scripts', 'mapa_dados.mjs')]);   // regera docs/MAPA_DADOS_GERADO.md a cada publicacao
}

secao('19. Trava unica do WhatsApp (10/12/2026: numero restrito por excesso): todo envio passa por R.evolution com cfg de R.evoCfg');
{
  const fora = [], cfgMao = [];
  const anda = (d) => { for (const n of readdirSync(join(RAIZ, d))) { const p = d + '/' + n; if (statSync(join(RAIZ, p)).isDirectory()) anda(p); else if (/\.(m?js)$/.test(n)) {
    const s = ler(p);
    if (/fetch\([^)]*\/message\/send/.test(s)) fora.push(p);
    if (/\{\s*url:\s*env\.EVO_URL/.test(s)) cfgMao.push(p);
  } } };
  anda('functions');
  const rg = ler('public/regras.js');
  ok(!fora.length, 'nenhum fetch direto para /message/send fora de public/regras.js' + (fora.length ? ': ' + fora.join(', ') : ''));
  ok(!cfgMao.length, 'nenhum cfg do Evolution montado a mao (sem db = sem trava)' + (cfgMao.length ? ': ' + cfgMao.join(', ') : ''));
  ok(rg.includes("chave = 'wa_trava_total'") && rg.includes('db: env.DB') && rg.includes('vendedor: 0.80, supervisor: 0.15, gerente: 0.05'), 'trava wa_trava_total no evolution() com cota 80/15/5 e evoCfg levando o DB');
}

secao('20. Telas da Central sem NaN/undefined/null e sem travar (resposta vazia, erro 500, sem rede) — testes/telas_sem_nan.mjs');
{
  const r = spawnSync(process.execPath, [join(RAIZ, 'testes', 'telas_sem_nan.mjs')], { encoding: 'utf8', timeout: 280000 });
  const linhas = (r.stdout || '').split(/\r?\n/);
  if (r.status === 2) ok(true, 'pulado: jsdom nao instalado nesta maquina (' + (linhas[0] || '') + ')');
  else ok(r.status === 0, (linhas.filter((l) => /FALHOU|TELAS:/.test(l)).join(' | ') || (r.stderr || '').slice(0, 300)));
}

secao('21. Placar secreto da Champions (Vitorio, 11/12/2026): vendedor/supervisor sem ponto, posicao ou placar; lance fica');
{
  const RG = require(join(RAIZ, 'public', 'regras.js'));
  const o = (t) => RG.ocultaPlacar(t);
  const liga = o('⚽ *Minha posição na Liga*\nVocê está em *12º lugar* com *45 pts*.\nLíder: João com 80 pts.');
  ok(liga === RG.SUSPENSE_PLACAR, 'pergunta da Liga vira a mensagem de placar secreto');
  const gol = o('⚽ GOL! 1039 - Marcelo fez *Super Pedido* (+5 pts)');
  ok(/Super Pedido/.test(gol) && !/pts|\+5/.test(gol), 'aviso de lance fica, sem os pontos');
  const res = o('📊 *API agora*\n💰 Faturado: *R$ 640.496*\n⚽ Hoje: 2 gol(s)\n🏆 Liga: 3º de 11, 80 pontos (18V 23E 0D)\n✅ Melhores na meta: 265 - Marcos');
  ok(/Faturado/.test(res) && /gol/.test(res) && !/Liga|pontos|3º/.test(res), 'resumo perde so a linha da Liga');
  const cer = 'Meta do 1º Tempo ainda dá\n👥 Positivação 30%\nVisita não vira pedido';
  ok(o(cer) === cer, 'texto sem placar passa igual (1º Tempo e positivação nao sao placar)');
  ok(RG.placarOcultoAtivo('2026-12-14', '2026-12-14') && !RG.placarOcultoAtivo('2026-12-14', '2026-12-13') && !RG.placarOcultoAtivo('off', '2026-12-20'), 'liga na data da flag; antes ou off = aberto');
  const rg = ler('public/regras.js');
  ok(rg.includes("chave = 'champions_oculta'") && /vendedor\|supervisor/.test(rg), 'filtro no evolution() para vendedor/supervisor');
  ok(ler('public/brasileirao.html').includes('/api/champions-oculta') && ler('public/tvapp.html').includes('/api/champions-oculta'), 'Champions e TV leem a mesma flag');
  ok(/Placar secreto/.test(RG.SUSPENSE_PLACAR) && /2x/.test(RG.SUSPENSE_PLACAR) && /3x/.test(RG.SUSPENSE_PLACAR) && /4x/.test(RG.SUSPENSE_PLACAR) && /5x/.test(RG.SUSPENSE_PLACAR), 'SUSPENSE_PLACAR traz o placar secreto e os aceleradores 2x->5x');
  ok(o(RG.SUSPENSE_PLACAR) === RG.SUSPENSE_PLACAR, 'ocultaPlacar nao remove o proprio texto do placar secreto');
  const comRodape = '🏆 *Anderson* (TPH · AS): 3º no Brasil AS · *28 pts* (9V 1E 0D)\n\n_Liga: lances com prova_\n\n📌 *Quer detalhar?* Digite o número 〔2〕\n*1* Meus lances de hoje\n*2* Regras da Liga\n*0* Voltar ao menu\n\n_🟢 Hoje (Clube da Venda · 10:55): pedidos colocados._\n\n_Essa resposta ajudou?_';
  ok(o(comRodape) === RG.SUSPENSE_PLACAR, 'resposta da Liga com submenu e rodape vira placar secreto + aceleradores');
  const bl = ler('functions/api/brasileirao-lances.js'), py = ler('scratch/build_brasileirao_dataset.py');
  for (const [d, m] of [['2026-12-14', '2'], ['2026-12-15', '2'], ['2026-12-16', '3'], ['2026-12-17', '4'], ['2026-12-18', '5']]) {
    ok(new RegExp(`'${d}':\\s*${m}\\b`).test(bl) && new RegExp(`'${d}':\\s*${m}\\b`).test(py), `multiplicador ${m}x configurado para ${d} no servidor e dataset`);
  }
  const ej = ler('functions/api/estudo-justificativas.js');
  ok(ej.includes('pedido_digitar') && ej.includes('ceven_api_pedidos'), 'justificativas monitora conversao de Pedido a Digitar em ate 2 dias');
  const ev = ler('functions/api/estudo-vendedores.js'), ap = ler('functions/_lib/jota/aprendizado.js');
  ok(ev.includes('escalarPlanosVencidos') && ap.includes('escalarPlanosVencidos'), 'planos vencidos escalam automaticamente para o gerente e entram no relatorio das 19h15');
  const mf = ler('functions/api/monitoria-funil.js');
  ok(mf.includes("regra_id LIKE 'CEREBRO:%'") && !/JOIN bot_msgs m ON substr\(m\.celular, -8\)/.test(mf), 'funil inclui CEREBRO e casa respostas sem JOIN pesado de substr');
  ok(ler('public/centraljota.html').includes("x.tipo !== 'celular' && (x.tela === 'tv' || x.tela === 'matriz')"), 'card de TVs na Central conta TVs e telas Matriz nao-celular');
}

secao('22. JOTA opcao 12 (Industrias do vendedor) + debounce nao gruda numero do menu (14/12/2026)');
{
  const botSrc = ler('functions/api/whatsapp/bot.js');
  ok(botSrc.includes("-25 seconds") && !botSrc.includes("'-3 minutes'") && botSrc.includes('ehOpcaoMenuNum'), 'bot.js usa janela de 25s e nunca gruda opcao numerica do menu (ex.: 0 + 12)');
  ok(/INSERT INTO bot_msgs \(celular, nome, direcao, texto, tipo\)[\s\S]{0,300}catch/.test(botSrc), 'bot.js faz retry ao gravar mensagem out no D1');
  const entSrc = ler('functions/_lib/jota/entende.js');
  ok(entSrc.includes("chave === '__produto__'") && entSrc.includes('painel_industrias.js'), 'entende.js chama painel_industrias direto na opcao 12 (__produto__)');

  const { respPainelIndustrias } = await imp('functions/_lib/jota/respostas/painel_industrias.js');
  let chamouRv = 0, chamouMostra = 0, sqlVendas = '';
  const rows380 = [
    { filial: 'TCA', rca: '380', vendedor: 'VINICIUS MARTINS BATISTA', cod_sup: '3', supervisor: 'JOSE JUNIOR', dados: JSON.stringify({ Fornecedor: 'FERRERO DO BRASIL IND DOCEIRA E ALIMENTAR LTDA #19950', 'Meta (R$)': 64400, 'Faturado líquido (R$)': 55281.13, 'Carteira pendente (R$)': 20159.06, 'Positivação (filial + CNPJ)': 60 }) },
    { filial: 'TCA', rca: '380', vendedor: 'VINICIUS MARTINS BATISTA', cod_sup: '3', supervisor: 'JOSE JUNIOR', dados: JSON.stringify({ Fornecedor: 'PEPSICO DO BRASIL LTDA #14024', 'Meta (R$)': 15400, 'Faturado líquido (R$)': 7488.21, 'Carteira pendente (R$)': 2713.55, 'Positivação (filial + CNPJ)': 29 }) },
    { filial: 'TCA', rca: '380', vendedor: 'VINICIUS MARTINS BATISTA', cod_sup: '3', supervisor: 'JOSE JUNIOR', dados: JSON.stringify({ Fornecedor: 'DURACELL COML IMP BRASIL #9066', 'Meta (R$)': 9800, 'Faturado líquido (R$)': 3721.31, 'Carteira pendente (R$)': 1116.9, 'Positivação (filial + CNPJ)': 10 }) }
  ];
  const envMock = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async all() { if (/FROM gerot_vendas/i.test(sql)) { sqlVendas = sql; return { results: rows380 }; } return { results: [] }; },
              async first() {
                if (/gerot_coleta_status/i.test(sql)) return { posicao: 'Atual · 14/12 16:00' };
                if (/gerot_vendedor_mes/i.test(sql)) return { p: 69, m: 112 };
                return null;
              }
            };
          }
        };
      }
    }
  };
  const BMock = { rv: async () => { chamouRv++; return null; }, mostra: async () => { chamouMostra++; return null; } };
  const txt = await respPainelIndustrias(envMock, BMock, { fil: 'TCA', rca: '380' });
  ok(/Indústrias — 380/.test(txt) && /Com meta \(3\):/.test(txt) && /Ferrero/.test(txt) && /Pepsico/i.test(txt), 'respPainelIndustrias devolve metas por industria do vendedor 380');
  ok(sqlVendas.includes('CAST(rca AS INTEGER)') && chamouRv === 0 && chamouMostra === 0, 'respPainelIndustrias filtra rca no SQL e nao chama B.rv()/B.mostra() sem uso');
}

secao('23. Abertura por gerencia (MCD, TPH, TPA) nas respostas do Brasil + Bom dia vs Boa tarde/noite');
{
  const { rotuloGerencia, chaveGerencia, gerenciaDeRca, FILIAIS_DUPLAS } = await imp('functions/_lib/jota/escopo.js');
  const { respHoje } = await imp('functions/_lib/jota/respostas/resumo.js');
  const { respZerados, respVisitas, respSemVisita, respDevolucao } = await imp('functions/_lib/jota/respostas/rota.js');
  const { respondeFicha } = await imp('functions/_lib/jota/motor_ficha.js');
  const { respMomentoDiretoria } = await imp('functions/_lib/jota/respostas/momentos.js');

  ok(FILIAIS_DUPLAS.has('MCD') && FILIAIS_DUPLAS.has('TPH') && FILIAIS_DUPLAS.has('TPA') && !FILIAIS_DUPLAS.has('API'), 'FILIAIS_DUPLAS contem MCD, TPH e TPA');
  ok(rotuloGerencia('API', '') === 'API' && rotuloGerencia('TPH', 'FABIO') === 'TPH · Fábio' && rotuloGerencia('TPH', 'VAGNER') === 'TPH · Vagner', 'rotuloGerencia formata filial simples e dupla');
  ok(rotuloGerencia('TPA', 'RADKE') === 'TPA · Radke' && rotuloGerencia('TPA', 'ANDERSON') === 'TPA · Anderson' && rotuloGerencia('MCD', 'CLEVERSON') === 'MCD · Cleverson' && rotuloGerencia('MCD', 'ADRIANO') === 'MCD · Adriano' && rotuloGerencia('TPH', '') === 'TPH · Outros', 'rotuloGerencia cobre os 6 gerentes + fallback Outros');
  ok(chaveGerencia({ filial: 'TPH', grupo: 'VAGNER' }) === 'TPH · Vagner', 'chaveGerencia le filial + grupo');

  const mapaMock = { porRca: new Map([['TPH|101', 'VAGNER'], ['TPH|102', 'FABIO']]) };
  ok(gerenciaDeRca(mapaMock, 'TPH', '0101') === 'TPH · Vagner' && gerenciaDeRca(mapaMock, 'TPH', '999') === 'TPH · Outros' && gerenciaDeRca(mapaMock, 'API', '1') === 'API', 'gerenciaDeRca normaliza RCA e devolve gerencia');

  const mkV = (filial, grupo, rca, nome, sup, dig, ped, visF, visP, zerado, fat = 10000, pend = 2000, meta = 20000, dev = 0) => ({
    filial, grupo, rca: String(rca), nome, supervisor: sup, canal: 'ROTA', varejo: true,
    dig, ped, visF, visP, comVenda: ped, zerado, semVisita: zerado && visF === 0, vendeuHoje: !zerado,
    fat, pend, meta, dev, devHoje: dev, devHojeCli: dev ? ['C1'] : [], devolucoes: [], pos: 10, metaPos: 20,
    visRealMes: visF, visPlanMes: visP, ehVendedorReal: true,
  });
  const vendBr = [
    mkV('API', '', 1, 'Marcos API', 'Sup API', 200000, 50, 30, 35, false, 800000, 100000, 1000000, 1000),
    mkV('TPH', 'VAGNER', 10, 'Lucas Vagner', 'Lucas', 250000, 80, 90, 100, false, 900000, 100000, 1000000, 500),
    mkV('TPH', 'FABIO', 20, 'Edi Fabio', 'Edi', 110000, 40, 20, 60, true, 300000, 50000, 900000, 2500),
    mkV('TPH', 'FABIO', 21, 'Priscila Fabio', 'Priscila', 0, 0, 10, 40, true, 200000, 20000, 600000, 0),
    mkV('TPA', 'RADKE', 30, 'Douglas Radke', 'Douglas', 220000, 60, 50, 60, false, 700000, 100000, 800000, 0),
    mkV('TPA', 'ANDERSON', 40, 'Leandro Anderson', 'Leandro', 80000, 20, 0, 30, true, 150000, 10000, 500000, 0),
    mkV('MCD', 'CLEVERSON', 50, 'Thiago Clev', 'Thiago', 120000, 35, 40, 50, false, 500000, 50000, 700000, 0),
    mkV('MCD', 'ADRIANO', 60, 'Alyfer Adriano', 'Alyfer', 90000, 25, 30, 40, false, 400000, 40000, 600000, 0),
  ];
  const porFil = {
    API: { macro: { dig: 200000, pedidos: 50, devHoje: 1000 } },
    TPH: { macro: { dig: 360000, pedidos: 120, devHoje: 2500 } },
    TPA: { macro: { dig: 300000, pedidos: 80, devHoje: 0 } },
    MCD: { macro: { dig: 210000, pedidos: 60, devHoje: 0 } },
  };
  const EBr = {
    nacional: true, nome: 'Brasil', filiais: ['API', 'TPH', 'TPA', 'MCD'],
    vend: vendBr, ocultos: [], outros: [],
    macro: { dig: 1070000, pedidos: 310, devHoje: 3500 },
    porFilial: porFil,
  };
  const BBr = {
    saude: async () => ({ hora_sp: '19:02' }),
    lances: async () => null,
    liga: async () => null,
    mostra: async () => null,
    sups: async (f) => ({ supervisores: f === 'TPH' ? [{ nome: 'LUCAS', cod: '50', fez_compromisso: true, iniciou_ret: true }, { nome: 'EDI', cod: '81', fez_compromisso: false, iniciou_ret: false }] : [] }),
    env: {
      DB: {
        prepare(sql) {
          const isDiaAnt = /(?:clube|cv)_venda_dia[\s\S]*dia </i.test(sql) || /ceven_api_pedidos[\s\S]*dia </i.test(sql) || /SELECT MAX\(dia\)/i.test(sql);
          return {
            bind() {
              return {
                async all() {
                  if (isDiaAnt) return { results: [{ dia: '2026-12-11' }] };
                  return { results: [] };
                },
                async first() {
                  if (/(?:clube|cv)_venda_dia WHERE dia = \?/i.test(sql)) return { val: 4100000, ped: 2500, vis: 3000, rot: 3500, com: 200 };
                  return null;
                }
              };
            }
          };
        }
      }
    }
  };

  const hojeTxt = await respHoje(BBr, EBr, 'HOJE');
  ok(hojeTxt.includes('*Por filial / gerência:*') && hojeTxt.includes('TPH · Vagner') && hojeTxt.includes('TPH · Fábio') && hojeTxt.includes('TPA · Radke') && hojeTxt.includes('TPA · Anderson') && hojeTxt.includes('MCD · Cleverson') && hojeTxt.includes('MCD · Adriano'), 'respHoje separa as 6 gerencias nas filiais duplas');
  ok(hojeTxt.includes('• *API* R$ 200.000'), 'respHoje mantem filiais unicas intactas (API)');
  ok(/Sugestão do Jota:.*TPH · Fábio/.test(hojeTxt), 'respHoje aponta zerados exatamente para TPH · Fábio (nao para TPH inteira)');

  const zerTxt = await respZerados(EBr, null);
  ok(zerTxt.includes('*Por filial / gerência*') && zerTxt.includes('🏢 *TPH · Fábio*') && zerTxt.includes('🏢 *TPA · Anderson*') && !zerTxt.includes('TPH · Vagner'), 'respZerados agrupa zerados por gerencia exata');

  const visTxt = respVisitas(EBr);
  ok(visTxt.includes('TPH · Vagner:') && visTxt.includes('TPH · Fábio:'), 'respVisitas separa TPH Vagner vs Fabio');

  const semVisTxt = respSemVisita(EBr);
  ok(semVisTxt.includes('*TPA · Anderson*'), 'respSemVisita agrupa por gerencia (TPA · Anderson)');

  const devTxt = respDevolucao(EBr, 'DEVOLUCOES DO MES');
  ok(devTxt.includes('*Por filial / gerência:*') && devTxt.includes('• TPH · Fábio: R$ 2.500') && devTxt.includes('• TPH · Vagner: R$ 500'), 'respDevolucao abre devolucoes por gerencia');

  const fichaTxt = respondeFicha(EBr, { indicadores: ['faturado'], abertura: 'filial', ordem: 'melhor', quantidade: 15 });
  ok(fichaTxt.includes('*Por filial / gerência') && fichaTxt.includes('TPH · Vagner:') && fichaTxt.includes('TPH · Fábio:'), 'motor_ficha abertura filial abre por gerencia');

  const momAbert = await respMomentoDiretoria(BBr, { nome: 'Vitório' }, EBr, 'abertura');
  const momTarde = await respMomentoDiretoria(BBr, { nome: 'Vitório' }, EBr, 'meio');
  const momNoite = await respMomentoDiretoria(BBr, { nome: 'Vitório' }, EBr, 'fechamento');
  ok(momAbert.texto.includes('Último dia útil'), 'momentoDiretoria Bom dia mostra Ultimo dia util');
  ok(!momTarde.texto.includes('Último dia útil') && !momNoite.texto.includes('Último dia útil'), 'momentoDiretoria Boa tarde e Boa noite NAO mostram dia anterior');
  ok(momNoite.texto.includes('*Por filial / gerência') && momNoite.texto.includes('TPH · Vagner') && momNoite.texto.includes('TPH · Fábio'), 'momentoDiretoria abre gerencias nas filiais duplas');
}

secao('24. Blindagem D1 (gate_3way/tv-vendedor/lab/justificativas) e escopo de gerencia (MCD/TPH/TPA)');
{
  const g3 = ler('functions/_lib/gate_3way.js');
  ok(!/EXISTS\s*\(SELECT 1 FROM ceven_api_pedidos p WHERE UPPER\(p\.filial\)/i.test(g3) && g3.includes('INNER JOIN ceven_api_pedidos p') && g3.includes('300000'), 'gate_3way usa INNER JOIN direto sem UPPER() correlacionado e tem cache 5min');
  const tvv = ler('functions/api/tv-vendedor.js');
  ok(!tvv.includes('COALESCE(rca_int, CAST(rca AS INTEGER))') && tvv.includes('pendenteGerot == null'), 'tv-vendedor so consulta gerot_carteira quando necessario e usa rca_int indexado');
  const sd = ler('functions/api/saude.js');
  ok(sd.includes('max-age=60') && sd.includes('Date.now() + 60000'), 'saude.js com cache de 60s');
  const ev = ler('functions/_lib/monitoria/eventos.js'), pl = ler('functions/_lib/monitoria/piloto.js'), cb = ler('functions/_lib/monitoria/cerebro.js'), lb = ler('functions/_lib/monitoria/laboratorio.js');
  ok(!ev.includes('substr(data_hora, 1, 10)') && !pl.includes('substr(data_hora, 1, 10)'), 'eventos.js e piloto.js usam coluna indexada dia em vez de substr(data_hora)');
  ok(cb.includes("date(?, '-60 days')"), 'cerebro.js diasBase limita varredura em 60 dias');
  ok(lb.includes('WITH agg AS'), 'laboratorio.js pre-agrega fato_visita em CTE antes do JOIN');

  const { achaPessoa } = await imp('functions/_lib/jota/escopo.js');
  const E_clev = {
    filiais: ['MCD'], grupo: 'CLEVERSON', nacional: false, nome: 'MCD · Cleverson',
    vend: [{ filial: 'MCD', grupo: 'CLEVERSON', rca: '442', nome: 'MARCELO MALESKI', supervisor: 'TIAGO MARTINES OTAVIANO', supCod: '542', canal: 'ROTA' }],
    ocultos: [],
    outros: [{ filial: 'MCD', grupo: 'ADRIANO', rca: '431', nome: 'JACKSON MARQUES DA SILVA', supervisor: 'ALYFER PEREIRA MENDES', supCod: '35', canal: 'AS' }],
  };
  const pOutVend = achaPessoa(E_clev, 'VENDEDOR JACKSON');
  const pOutRca = achaPessoa(E_clev, 'VENDEDOR 431');
  const pOutSup = achaPessoa(E_clev, 'SUPERVISOR ALYFER');
  const pOutSupCod = achaPessoa(E_clev, 'SUPERVISOR 35');
  const pProp = achaPessoa(E_clev, 'MARCELO MALESKI');
  ok(pOutVend && pOutVend.tipo === 'outro_grupo', 'gerente com grupo NAO recebe vendedor de outra gerencia (outro_grupo)');
  ok(pOutRca && pOutRca.tipo === 'outro_grupo', 'gerente com grupo NAO recebe RCA de outra gerencia (outro_grupo)');
  ok(pOutSup && pOutSup.tipo === 'outro_grupo' && pOutSupCod && pOutSupCod.tipo === 'outro_grupo', 'gerente com grupo NAO recebe supervisor por nome nem codigo de outra gerencia');
  ok(pProp && pProp.tipo === 'vend' && pProp.alvo.rca === '442', 'gerente recebe normalmente vendedor do proprio grupo');

  const piSrc = ler('functions/_lib/jota/respostas/painel_industrias.js');
  const giSrc = ler('functions/_lib/jota/respostas/gerot_industria.js');
  const entSrc = ler('functions/_lib/jota/entende.js');
  ok(piSrc.includes('cam.grupo') && piSrc.includes('mapaGrupoGestao') && piSrc.includes('pertenceGrupo') && piSrc.includes('|(cam.inds || []).join') || piSrc.includes('grupoRaw] = marcador.split'), 'painel_industrias filtra por grupo e preserva grupo no 7o campo do marcador');
  ok(piSrc.includes('grupoRaw] = marcador.split') && giSrc.includes('esc.grupo') && entSrc.includes('grpGer'), 'entende.js e gerot_industria.js propagam trava de grupo do gerente');
}

secao('18. CUSTO D1 (Vitorio, 18/12/2026: "isso tem que estar no gabarito ou vai inviabilizar o projeto")');
{
  // dez/2026: o VIEW cv_venda_dia recalculava pedidos+visitas a cada leitura (163 mil/dia = 1,5 bi de linhas). Tela e JOTA leem TABELA; o calculo pesado so na coleta.
  const lista = (dir) => { const out = []; const anda = (d) => { for (const n of readdirSync(join(RAIZ, d), { withFileTypes: true })) { const q = d + '/' + n.name; if (n.isDirectory()) { if (n.name !== 'node_modules') anda(q); } else if (/\.(js|mjs)$/.test(n.name)) out.push(q); } }; anda(dir); return out; };
  const fx = lista('functions');
  const views = fx.filter((a) => /CREATE\s+VIEW/i.test(ler(a)));
  ok(!views.length, 'nenhum codigo cria VIEW no D1 (view pesado em caminho quente = conta alta)' + (views.length ? ': ' + views.join(', ') : ''));
  const calc = fx.filter((a) => a !== 'functions/api/cron-ceven-partner.js' && /cv_venda_dia_calc/.test(ler(a)));
  ok(!calc.length, 'so a coleta (cron-ceven-partner) le cv_venda_dia_calc' + (calc.length ? ': ' + calc.join(', ') : ''));
  const cp = ler('functions/api/cron-ceven-partner.js');
  ok(/INSERT INTO cv_venda_dia_t/.test(cp) && /IS NOT excluded\./.test(cp), 'cv_venda_dia_t e atualizado na coleta gravando so a linha que mudou');
  ok(/WHERE ceven_api_pedidos_itens\.qt_pedida IS NOT excluded\.qt_pedida/.test(cp), 'itens de pedido: item igual nao regrava (21/12/2026, 278 mil linhas/dia)');
  const apaga = fx.filter((a) => /^functions\/api\/cron-/.test(a) && ler(a).split('\n').some((l) => /DELETE FROM (ceven_api_pedidos_itens|ceven_api_pedidos|ceven_api_visitas|cv_venda_dia_t)\b/.test(l) && !/dia < date\('now', '-\d+ days'\)/.test(l)));
  ok(!apaga.length, 'cron nao apaga e regrava as tabelas grandes da coleta (so limpeza por idade)' + (apaga.length ? ': ' + apaga.join(', ') : ''));
}

secao('19. MENUS DO JOTA por papel e tela de casos (Vitorio, 21/12/2026: "revisar todas as perguntas... dos gerentes e diretoria montar um menu")');
{
  const LM = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'jota', 'respostas', 'liga_mix.js')).href);
  ok(Array.isArray(LM.MENU_GERENTE) && LM.MENU_GERENTE.length >= 10 && LM.MENU_GERENTE.every((x) => x.r && x.q), 'menu do gerente existe e todo item tem rotulo e pergunta');
  ok(Array.isArray(LM.MENU_DIRETORIA) && LM.MENU_DIRETORIA.length >= 10 && LM.MENU_DIRETORIA.every((x) => x.r && x.b && /FIL/.test(x.f)), 'menu da diretoria existe: pergunta do Brasil e da filial (k FIL) em todo item');
  ok(/MENU DO JOTA/.test(LM.respAjuda({ nome: 'MARCELO', papel: 'gerente', filial: 'API' })) && /MENU DO JOTA/.test(LM.respAjuda({ nome: 'VITORIO', papel: 'diretoria' })), "'menu' do gerente e da diretoria devolve o menu numerado (antes: texto generico e numero vazio)");
  const en = ler('functions/_lib/jota/entende.js');
  ok(/MENU DO GERENTE E DA DIRETORIA/.test(en) && /〔\(G\|MG\|MS\|V\):/.test(en), 'numero do gerente/diretoria abre o item do menu e respeita painel/cascata (〔G:〕〔MG:〕〔MS:〕〔V:〕)');
  ok(/const emSubmenu = [^\n]*〔\\d\{1,2\}〕/.test(en), 'vendedor: numero depois de um item do menu e do menu, nao cliente de lista antiga da conversa');
  ok(!/Liga|Champion/i.test(LM.MENU_GERENTE.concat(LM.MENU_DIRETORIA).map((x) => x.r).join(' ')), 'menus novos sem Liga (Champions encerrada)');
  const ej = ler('functions/api/estudo-justificativas.js'), jh = ler('public/justificativas.html');
  ok(/casos === 'semck'|get\('casos'\) === 'semck'/.test(ej) && /casosSemCk/.test(jh) && /data-cat=/.test(jh), 'justificativas: todo card do estudo sem check-in abre os casos (quem, cliente, hora)');
  ok(/wa\.me\//.test(jh) && !/enviarTexto/.test(ej), 'justificativas: enviar = WhatsApp de quem esta na Central (o JOTA nao envia sozinho)');
  ok(/@media \(max-width:700px\)[\s\S]*table\.cards tr \{ display:block/.test(jh), 'justificativas: tabelas viram cartao no celular');
  const it = ler('functions/_lib/jota/intencao.js');
  ok(/\(Number\(x\.f\) \|\| 0\) \+ \(Number\(x\.p\) \|\| 0\)\) \/ Number\(x\.m\)/.test(it), 'lista de vendedores: % da meta = faturado + carteira (nunca so faturado)');
  ok(/sem dia útil restante no mês/.test(ler('functions/_lib/jota/respostas/rota.js')), 'positivacao: sem dia util restante nao divide por 0');
  // Central: todo iframe aponta para tela que existe (21/12/2026: Sistema > Equipe abria /equipe.html, que nao existe, e caia na Matriz)
  const cv = ler('public/central-v2.html');
  const quebrados = [...cv.matchAll(/'\/([a-z0-9-]+)(?:\.html)?\?embed=1'/g)].map((m) => m[1]).filter((p) => !existsSync(join(RAIZ, 'public', p + '.html')));
  ok(!quebrados.length, 'Central: toda aba embutida abre uma tela que existe' + (quebrados.length ? ': ' + quebrados.join(', ') : ''));
  { const FE = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'feriados.js')).href), AC = await import(pathToFileURL(join(RAIZ, 'functions', '_lib', 'jota', 'acabamento.js')).href);
    ok(FE.semRotaRegular('2026-12-21') && FE.semRotaRegular('2027-01-04') && !FE.semRotaRegular('2027-01-05') && !FE.semRotaRegular('2026-12-18'), 'sem rota regular de 19/12 a 04/01; volta sozinho em 05/01');
    const r = AC.tiraRota('Digitado: *R$ 1* em *1* pedido\nVisitas da rota: 97 de 3.180 (com venda na rota: 11) · zerados: 268\n• *TPA* R$ 1 · 2 ped. · visitas 11/197 · 12 zerado(s)\n🎯 *Sugestão do Jota:* ver os zerados da TPH.');
    ok(!/visita|zerad/i.test(r) && /Digitado/.test(r) && /2 ped\./.test(r), 'sem rota regular: resposta da venda sai sem visitas e zerados (Vitorio 21/12/2026)'); }
  const evh = ler('public/estudo-vendedores.html');
  ok(/function blocoScore/.test(evh) && /de \$\{tot\} pts/.test(evh) && /nota × peso ÷ 100/.test(evh), 'ficha do vendedor: score explicado (Resultado 60 + Comportamento 40, nota x peso, cores)');
  ok(/const IV_SENT/.test(evh) && /celIV\(/.test(evh), 'ficha do vendedor: IVs com cor contra a filial e seta contra o mes anterior');
  ok(/function abreCliente/.test(evh) && /function abreCliente/.test(jh) && /irPara\('operacao', 'cliente'/.test(evh), 'clicar no cliente abre a aba Clientes da Central (historico completo)');
  ok(!/\.tag \{[^}]*background:#1b2742/.test(evh), 'ficha do vendedor: selo legivel no modo claro (sem fundo escuro fixo)');
  { const JG = ler('functions/_lib/monitoria/jogo.js'), c2 = ler('functions/api/central-v2.js');
    ok(/celularDeTeste\(celular\)\) return/.test(JG) && /!B\.seco\) \{/.test(ler('functions/_lib/jota/respostas/momentos.js')), 'focos: auditoria (55000...), numero de teste e resposta seca nunca viram foco (22/12/2026: 67 de 17-22/12 eram teste)');
    ok(/export async function avaliaPendentes/.test(JG) && /avaliaPendentes\(db, hoje\)/.test(c2), 'focos: conferencia de todo dia pendente dos ultimos 7, sem depender do relatorio noturno');
    ok(/focos_7d: focosRows\.filter\(\(f\) => f\.cumpriu != null\)/.test(c2) && /NOT LIKE '55000%'/.test(c2), 'focos: % cumpridos so sobre o que ja foi conferido e sem numero de teste');
    ok(/Focos por vendedor/.test(cv) && /Proativo desligado/.test(cv), 'focos: tela por vendedor, tipo por extenso e aviso de proativo desligado'); }
  { const SI = ler('functions/_lib/jota/respostas/simples.js'), IT = ler('functions/_lib/jota/intencao.js');
    ok(/export async function respFaltaMeta/.test(SI) && /Faturado líquido \(R\$\)/.test(SI) && /Carteira pendente \(R\$\)/.test(SI) && /H00 · QUANTO FALTA PARA A META, SIMPLES/.test(IT), "'quanto falta para a meta' simples: uma linha por filial/supervisor, falta e % (faturado + carteira do GEROT)"); }
  { // 22/12/2026 (Vitorio: 'ainda resquicios de tema escuro'): tela aberta dentro da Central nao fixa fundo escuro fora das variaveis do :root
    const pgs = ['estudo-vendedores', 'justificativas', 'custos-d1', 'cliente', 'estudo', 'envios', 'jota-uso', 'saude', 'divergencias'];
    const ruins = pgs.filter((p) => existsSync(join(RAIZ, 'public', p + '.html'))).flatMap((p) => ler('public/' + p + '.html').split('\n').filter((l) => !/:root|--bg:/.test(l) && /background:\s*#[0-3][0-9a-f][0-3][0-9a-f][0-5][0-9a-f]\b/i.test(l) && !/\.msg|\.barra/.test(l)).map(() => p));
    ok(!ruins.length, 'telas da Central sem fundo escuro fixo (seguem o tema)' + (ruins.length ? ': ' + [...new Set(ruins)].join(', ') : '')); }
  ok(/renderUsoParte/.test(cv) && /irPara\('cerebro','usojota'\)/.test(cv) && !/irPara\('gestao','uso'\)/.test(cv), 'Central: uso do JOTA no MONITOR.IA; Gestao = equipe e pessoas');
  { // 22/12/2026 (Vitorio: 'precisa de um botao gestao de equipe e um de pessoas? agrupar tudo... acessos, liberacoes, perfil, menus, cargo'): UM botao
    const pe = ler('public/pessoas.html'), pj = ler('functions/api/pessoas.js'), ge = ler('public/gestao-equipe.html'), cj = ler('functions/api/central-v2.js');
    ok(/Equipe &amp; Acessos\n\s*<\/button>/.test(cv) && !/👥 Pessoas<\/button>/.test(cv) && !/Liberar Acessos<\/button>/.test(cv) && /onclick="irPara\('gestao','acessos'\)"/.test(cv), 'Central: um botao Equipe & Acessos (sem abas Gestao/Pessoas, Liberar Acessos dentro dele)');
    ok(/O que vê hoje/.test(pe) && /Mudanças agendadas/.test(pe) && /acao: 'permissoes'/.test(pe) && /central-auth\?acao=' \+ b\.dataset\.ac/.test(pe) && /f=pend|'f'\)/.test(pe), 'Equipe & Acessos: ficha com o que ve (menu e escopo), assuntos, acesso a Central e agenda');
    ok(/escopo_json FROM bot_contatos/.test(pj) && /pessoas_agenda WHERE aplicado_em IS NULL ORDER BY desde/.test(pj) && /defina o cargo primeiro/.test(pj) && /perfil <> 'master'/.test(pj), 'pessoas.js: permissoes, agenda no topo, cargo cria contato do JOTA, perfil da Central segue o cargo');
    ok(/central-auth\?acao=eu/.test(ge), 'Gestao de Equipe dentro da Central usa o login da Central (sem pedir identificacao)');
    { const ev2 = ler('public/estudo-vendedores.html'), ej = ler('functions/api/estudo-vendedores.js');
      ok(/carteira_mes/.test(ej) && /tr\.cm\[data-cm\]/.test(ev2) && /deixou de comprar/.test(ev2) && /const se = \(a, b, bom = 1\)/.test(ev2), 'ficha: clicar no mes da carteira lista os clientes (voltou/deixou de comprar) e setas mes a mes');
      ok(!/Recompra/.test(ev2) && !/Recompra/.test(ej), 'ficha: meta e Recorrencia (nome do GEROT), nunca Recompra'); }
    { const sa = ler('public/supervisores-analise.html'), sj = ler('functions/api/estudo-supervisores.js');   // 22/12/2026: aba Supervisores = desempenho do supervisor
      ok(/supervisores-analise\.html\?embed=1/.test(cv) && /irPara\('cerebro','estudos'\)/.test(cv) && /estudo\.html\?embed=1/.test(cv), 'Central: Supervisores = analise de desempenho; o estudo fica no Cerebro');
      ok(/ceven_api_supervisores_ret/.test(sj) && /ceven_api_compromisso_vend/.test(sj) && /ceven_api_pedidos/.test(sj) && /semRotaRegular/.test(sj) && !/fetch\(/.test(sj), 'estudo-supervisores: RET + compromisso + pedidos do D1 (sem CEVEN direto), dias uteis fora do periodo sem rota');
      ok(/R\$ do dia com ele junto/.test(sa) && /Compromisso calibrado/.test(sa) && /Todas as visitas do RET/.test(sa) && /max-width: 900px/.test(sa), 'tela Supervisores: RET, efeito na venda, compromisso calibrado, clientes do RET, celular');
      ok(/Desvios para tratar/.test(sa) && /Destaques para parabenizar/.test(sa) && /Mês a mês/.test(sa) && /RET a RET/.test(sa) && /Por vendedor:/.test(sa) && /Próximo RET/.test(sa) && /function halter\(/.test(sa) && /desvios: DESV, destaques: DEST/.test(sj) && /\(CLT\|PJ\|SUP\)/.test(sj), 'Supervisores para decisao: diagnostico com acao, mes a mes x filial, compromisso calibrado/automatico, mapa dos dias, proximo RET; prefixo SUP fora da equipe');
      ok(/supervisores_ret_detalhe/.test(sj) && /itens_pulados/.test(sj) && /Nota do RET/.test(sa) && /Checklist do RET/.test(sa) && /data-dr="' \+ dr/.test(sa) && /function abre\(dr\)/.test(sa), 'Supervisores: nota e checklist do RET (Preparacao, Gondola, Negociacao, Fechamento) e itens que ele pula'); }
    ok(/pessoas_agenda_em/.test(cj) && /aplicaAgendados\(env\)/.test(cj), 'mudanca agendada vale sozinha (Central aplica 1x por hora)'); }
}

// ---------------------------------------------------------------- Central no celular (02/01/2027)
secao('Central no celular: filtros em gaveta, ficha sozinha na tela, ranking compacto, mes certo e sem Champions (Vitorio, 02/01/2027)');
{
  const cv = ler('public/central-v2.html'), cj = ler('public/central-celular.js'), cc = ler('public/central-celular.css'), c2 = ler('functions/api/central-v2.js');
  ok(/mes: mesAtual\(\)/.test(cv) && !/mes: '20\d\d-/.test(cv), 'Central abre no mes atual (nunca mes fixo no codigo)');
  ok(!/data-mod="champions"/.test(cv) && !/enviarJota\('liga'\)/.test(cv) && !/CARD 4/.test(cv), 'Central: Champions fora do menu, da tela inicial e dos atalhos do JOTA');
  ok(/central-celular\.js/.test(cv) && /cjCelJs/.test(cv) && /cj-aberto/.test(cj) && /cj-ficha #lado/.test(cc), 'celular: o modulo unico entra em toda aba (filtro em gaveta; ficha sem a lista)');
  ok(/function rankingHtml/.test(cv) && !/Explodir →/.test(cv), 'filiais, supervisores e vendedores em ranking compacto, nao em cartao grande');
  ok(/com-frame \{ overflow: hidden/.test(cv) && !/embed-frame \{[^}]*100vh/.test(cv), 'uma rolagem so quando ha tela embutida');
  ok(/setSelectionRange/.test(cv) && /STATE\.filters\.busca = '';/.test(cv), 'busca nao perde o cursor e nao vaza para outra tela');
  ok(/mesFechado \? fat : Number\(a\.captacao\)/.test(c2) && /semRota \? 0 : Number\(c\.visitas_rota\)/.test(c2) && /!semRota && inf\.isAS/.test(c2), 'mes fechado = faturado final; dia sem rota regular nao conta zerado nem visita');
  const LM = await imp('functions/_lib/jota/respostas/liga_mix.js');
  const mv = LM.respAjuda({ nome: 'ANA', papel: 'vendedor' }), ms = LM.respAjuda({ nome: 'ANA', papel: 'supervisor' });
  ok(!/Liga|Champion/i.test(mv + ms), 'JOTA: menu do vendedor e do supervisor sem Liga');
  ok(/\*3\.\* Meus pedidos/.test(mv) && /\*4\.\* Pedidos da equipe/.test(ms), 'JOTA: os outros numeros do menu nao mudaram');
}

// ---------------------------------------------------------------- Supervisores: a CONTA da ficha (22/12/2026)
// Vitorio: "acha realmente que esta no gabarito?" -> nao bastava conferir texto na tela: aqui a ficha roda num D1 de mentira com o caso conhecido.
secao('Supervisores: conta da ficha (pedido ate 7 dias, mediana, compromisso por dias, evolucao entre RETs, RCA do supervisor)');
{
  const { onRequest } = await imp('functions/api/estudo-supervisores.js');
  const raw = new (require('better-sqlite3'))(':memory:');
  raw.exec(`CREATE TABLE config_flags (chave TEXT, valor TEXT); INSERT INTO config_flags VALUES ('jota_admin_token','teste-supervisores-0123456789abcdef');
    CREATE TABLE arvore_supervisores (filial TEXT, rca TEXT, sup_id TEXT, sup_nome TEXT, nome TEXT);
    CREATE TABLE ceven_api_supervisores_ret (dia TEXT, filial TEXT, supervisor_nome TEXT, codigo_cliente TEXT, cliente_nome TEXT, checkin TEXT, checkout TEXT, vendedor_id TEXT, vendedor_nome TEXT);
    CREATE TABLE ceven_api_compromisso_vend (dia TEXT, filial TEXT, supervisor_id TEXT, supervisor_nome TEXT, vendedor_id TEXT, vendedor_nome TEXT, positivacao INT, faturamento REAL);
    CREATE TABLE ceven_api_pedidos (filial TEXT, numero TEXT, dia TEXT, vendedor_id TEXT, codigo_cliente TEXT, valor_digitado REAL);
    CREATE TABLE gerot_vendedor_mes (mes TEXT, filial TEXT, rca TEXT, cod_sup TEXT, supervisor TEXT, vendedor TEXT, meta REAL, fat_liq REAL, carteira REAL, pos INT, meta_pos INT, dados TEXT);
    CREATE TABLE supervisores_ret_detalhe (filial TEXT, supervisor TEXT, data_ref TEXT, json TEXT);
    CREATE TABLE gerot_cliven_clientes (filial TEXT, cliente TEXT, nome TEXT, municipio TEXT);
    INSERT INTO arvore_supervisores VALUES ('TST','1','9','CARLOS LIMA','ANA'),('TST','2','9','CARLOS LIMA','BIA'),('TST','99','9','CARLOS LIMA','SUP CARLOS LIMA');
    INSERT INTO gerot_vendedor_mes VALUES ('2026-11','TST','1','9','CARLOS LIMA','ANA',10000,8000,1000,5,10,'{}'),('2026-11','TST','2','9','CARLOS LIMA','BIA',10000,9000,2000,5,10,'{}');`);
  const DU = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'];
  const P = raw.prepare('INSERT INTO ceven_api_pedidos VALUES (?,?,?,?,?,?)'), Cm = raw.prepare('INSERT INTO ceven_api_compromisso_vend VALUES (?,?,?,?,?,?,?,?)'); let n = 0;
  for (const d of DU) {
    const ret = d === '2026-11-12' || d === '2026-11-16';
    P.run('TST', String(++n), d, '1', '600', ret ? 1500 : d === '2026-11-11' ? 100000 : 1000);   // ANA: pedido gigante dia 11 (fora da curva)
    P.run('TST', String(++n), d, '2', '700', 800);                                                  // BIA vende 800 todo dia
    Cm.run(d, 'TST', '9', 'CARLOS LIMA', '1', 'ANA', 0, 1200); Cm.run(d, 'TST', '9', 'CARLOS LIMA', '2', 'BIA', 0, 500); Cm.run(d, 'TST', '9', 'CARLOS LIMA', '99', 'SUP CARLOS LIMA', 0, 300);
  }
  P.run('TST', String(++n), '2026-11-13', '1', '500', 3000);   // cliente do RET de 12/11 compra no dia seguinte
  P.run('TST', String(++n), '2026-11-10', '99', '800', 700);   // venda no codigo do proprio supervisor
  raw.exec(`INSERT INTO ceven_api_supervisores_ret VALUES ('2026-11-12','TST','CARLOS LIMA','500','11.111.111/0001-11','2026-11-12T09:00:00','2026-11-12T09:20:00','1','ANA'),('2026-11-16','TST','CARLOS LIMA','501','22.222.222/0001-22','2026-11-16T09:00:00','2026-11-16T09:03:00','1','ANA')`);
  const vis = (t, nota, it) => ({ id: t, checkin_time: t + '.000Z', ia_score: nota, checklist: { steps: [{ name: 'GÔNDOLA', done: it.filter((x) => x[1]).length, total: it.length, items: it.map(([label, done]) => ({ label, done })) }] } });
  raw.prepare('INSERT INTO supervisores_ret_detalhe VALUES (?,?,?,?)').run('tst1', 'CARLOS LIMA', '2026-11-12', JSON.stringify({ dias: [{ data: '2026-11-12', visitas: [vis('2026-11-12T09:00:00', 70, [['Cross', false], ['Ruptura', false], ['Preço', true]])] }] }));
  raw.prepare('INSERT INTO supervisores_ret_detalhe VALUES (?,?,?,?)').run('tst1', 'CARLOS LIMA', '2026-11-16', JSON.stringify({ dias: [{ data: '2026-11-16', visitas: [vis('2026-11-16T09:00:00', 90, [['Cross', true], ['Ruptura', true], ['Preço', true]])] }] }));
  const req = (q) => ({ url: 'https://x.pages.dev/api/estudo-supervisores?' + q + '&de=2026-11-09&ate=2026-11-19&chave=teste-supervisores-0123456789abcdef', headers: { get: () => null } });
  const d = await (await onRequest({ request: req('ficha=TST%7C9'), env: { DB: d1(raw) } })).json();
  const ana = (d.vendedores || []).find((v) => v.rca === '1') || {}, bia = (d.calib || []).find((c) => c.rca === '2') || {}, ca = (d.calib || []).find((c) => c.rca === '1') || {};
  const v12 = (d.visitas || []).find((v) => v.dia === '2026-11-12') || {}, en = ((d.efetividade || {}).entre || {}).lista || [];
  ok(d.ok === true, 'ficha do supervisor responde no D1 de teste' + (d.erro ? ' (' + d.erro + ')' : ''));
  ok(!(d.vendedores || []).some((v) => v.rca === '99'), 'o RCA do proprio supervisor ("SUP Carlos Lima") nao entra como vendedor da equipe');
  ok(d.propria && d.propria.rca === '99' && d.propria.dias.length === 1 && d.propria.dias[0].v === 700, 'venda no codigo do proprio supervisor aparece separada (R$ 700 em 10/11)');
  ok(v12.valor === 0 && v12.v7 === 3000 && v12.d7 === '2026-11-13' && d.resumo.ret_conv === 50 && d.resumo.ret_conv_dia === 0, 'RET que vira pedido nos 7 dias seguintes conta (cliente visitado 12/11 comprou R$ 3.000 em 13/11): 50% em 7 dias, 0% no dia');
  ok(ana.media_acomp === 1500 && ana.media_normal === 1000 && ana.efeito_pct === 50, 'efeito com ele junto pela MEDIANA do mesmo vendedor: pedido de R$ 100 mil fora da curva nao vira -50% (deu ' + ana.efeito_pct + '%)');
  ok(ca.ok === 4 && ca.dias === 9 && ca.leitura === 'calibrado' && bia.ok === 9 && bia.leitura === 'fácil demais', 'compromisso lido pelos DIAS cumpridos: Ana 4 de 9 = calibrado; Bia 9 de 9 = facil demais');
  ok(en.length === 1 && en[0].delta === 20 && en[0].passou.includes('Cross') && en[0].passou.includes('Ruptura'), 'evolucao entre RETs: nota 70 -> 90 e passou a fazer Cross e Ruptura');
  ok(((d.efetividade || {}).depois || {}).n === 2, 'antes x depois do RET: os 2 RETs com 3 dias uteis antes e depois entram');
  ok((d.desvios || []).every((x) => x.k) && (d.destaques || []).every((x) => x.k) && (d.destaques || []).some((x) => /Evoluiu/.test(x.t)), 'todo desvio e destaque abre um detalhe (k) e a evolucao da Ana vira destaque para parabenizar');
  const l = await (await onRequest({ request: req('lista=1'), env: { DB: d1(raw) } })).json();
  ok(l.ok && (l.supervisores || []).length === 1 && l.supervisores[0].equipe === 2, 'lista: um supervisor com 2 vendedores (sem o RCA dele)');
}

secao('Corte por produto do GEROT (Vitorio, 28/12/2026: "olhar os cortes comercial X estoque disponivel")');
{
  const { onRequestGet, onRequestPost } = await imp('functions/api/gerot-carga.js');
  const raw = new (require('better-sqlite3'))(':memory:');
  const DB = d1(raw); DB.batch = async (sts) => { for (const s of sts) await s.run(); };
  const env = { DB, EVO_KEY: 'k-teste' };
  const H = { get: (n) => (n === 'x-evo-key' ? 'k-teste' : null) };
  const post = async (b) => (await onRequestPost({ request: { url: 'https://x/api/gerot-carga', headers: H, json: async () => b }, env })).json();
  const get = async (q) => (await onRequestGet({ request: { url: 'https://x/api/gerot-carga?' + q, headers: H }, env })).json();
  const g0 = await get('mes=2026-12&corte_sku=1&filial=TSJ');
  ok(g0.hashes && Object.keys(g0.hashes).length === 0, 'GET de hashes do corte por produto responde mesmo antes da primeira carga (cria a tabela)');
  const p1 = await post({ corte_sku: [{ mes: '2026-12', filial: 'TSJ', sku: '3801', produto: 'SARDINHA', corte_com: 1200.5, corte_log: 0, corte_un_com: 48, corte_un_log: 0, venda_bruta: 9000, hash: 'h1' }, { mes: '2026-12', filial: 'x', sku: '1', hash: 'h' }] });
  const p2 = await post({ corte_cli_sku: [{ mes: '2026-12', filial: 'TSJ', cliente: '359335', nome: 'CLIENTE', sku: '3801', produto: 'SARDINHA', corte_com: 800, corte_log: 50, hash: 'h2' }] });
  const g1 = await get('mes=2026-12&corte_sku=1&filial=TSJ'), g2 = await get('mes=2026-12&corte_cli_sku=1');
  const lin = raw.prepare('SELECT * FROM gerot_corte_sku').all();
  ok(p1.corte_sku === 1 && lin.length === 1 && lin[0].corte_com === 1200.5 && lin[0].corte_un_com === 48, 'grava corte comercial por filial x produto (R$ e unidades) e recusa filial invalida');
  ok(p2.corte_cli_sku === 1 && g1.hashes['TSJ|3801'] === 'h1' && g2.hashes['TSJ|359335|3801'] === 'h2', 'grava corte por cliente x produto e devolve o hash para so regravar o que mudou');
  await post({ corte_sku: [{ mes: '2026-12', filial: 'TSJ', sku: '3801', produto: 'SARDINHA', corte_com: 1300, hash: 'h1b' }] });
  ok(raw.prepare('SELECT corte_com FROM gerot_corte_sku').get().corte_com === 1300 && raw.prepare('SELECT COUNT(*) n FROM gerot_corte_sku').get().n === 1, 'corte que mudou atualiza a mesma linha (sem apagar e regravar)');
  await post({ mes: '2026-12', corte_cli_sku_remover: ['TSJ|359335|3801'] });
  ok(raw.prepare('SELECT COUNT(*) n FROM gerot_corte_cli_sku').get().n === 0, 'corte que sumiu do GEROT sai do D1');
  const col = readFileSync(join(RAIZ, 'pipeline/gerot_motor_coleta.mjs'), 'utf8');
  const { cortesDaVisita } = await imp("functions/_lib/pedido_status.js");
  const cv = cortesDaVisita({ itens_cortados: [{ codigo: "7013", descricao: "MAIONESE HEINZ POTE", qt_cortada: 24 }], skus: [{ codigo: "7013", quantidade: 24, total: 268.56 }] });
  ok(cv.n === 1 && JSON.parse(cv.json)[0].v === 268.56 && cortesDaVisita({}).json === null, "item cortado do CEVEN (Maionese Heinz Pote -24un) vira R$ 268,56 pelo preco do proprio pedido; sem corte = nada");
  ok(/const ct = cortesDaVisita\(v\)/.test(ler("functions/api/cron-varredura-central.js")), "rechecagem ate faturar grava tambem o corte item a item (antes so o status)");
  ok(/queryParam: 'corte_sku'/.test(col) && /\['fi', 'cl', 'sk'\]/.test(col) && /cC <= 0 && cL <= 0\) continue/.test(col), 'coleta envia so os produtos/clientes com corte, por hash');
}

secao('Custo do D1: linha igual nao e regravada (auditoria de 02/01/2027)');
{
  const SQ = require('better-sqlite3');
  const monta = (raw) => { const DB = d1(raw); DB.batch = async (sts) => { const o = []; for (const s of sts) o.push(await s.run()); return o; }; return DB; };
  const env = (raw) => ({ DB: monta(raw), EVO_KEY: 'k-teste' });
  const H = { get: (n) => (n === 'x-evo-key' ? 'k-teste' : null) };
  const mud = (raw) => raw.prepare('SELECT total_changes() n').get().n;
  // 1) resumos do GEROT: carga repetida nao grava nada; muda so a linha que mudou; sai so o que sumiu; lista vazia nao apaga
  const { onRequestPost } = await imp('functions/api/gerot-carga.js');
  const raw = new SQ(':memory:');
  raw.exec("CREATE TABLE gerot_rfv_resumo (mes TEXT NOT NULL, filial TEXT NOT NULL, sup_cod TEXT NOT NULL DEFAULT '', rca TEXT NOT NULL DEFAULT '', segmento TEXT NOT NULL, clientes INTEGER, valor_120d REAL, em TEXT, PRIMARY KEY (mes, filial, sup_cod, rca, segmento))");
  const ev = env(raw), post = async (b) => (await onRequestPost({ request: { url: 'https://x/api/gerot-carga', headers: H, json: async () => b }, env: ev })).json();
  const L = (v) => [{ mes: '2027-01', filial: 'TBL', sup_cod: '1', rca: '10', segmento: 'OURO', clientes: 3, valor_120d: 10.5 }, { mes: '2027-01', filial: 'TBL', sup_cod: '1', rca: '11', segmento: 'OURO', clientes: v, valor_120d: null }];
  await post({ rfv_resumo: L(5) }); let a = mud(raw);
  await post({ rfv_resumo: L(5) }); const rep = mud(raw) - a; a = mud(raw);
  await post({ rfv_resumo: L(6) }); const um = mud(raw) - a;
  ok(rep === 0 && um === 1, 'resumo do GEROT repetido grava 0 linhas; um vendedor mudou = 1 linha');
  await post({ resumo_vivos: { nome: 'rfv_resumo', mes: '2027-01', chaves: [] } });
  const n0 = raw.prepare('SELECT COUNT(*) n FROM gerot_rfv_resumo').get().n;
  const sv = await post({ resumo_vivos: { nome: 'rfv_resumo', mes: '2027-01', chaves: [['TBL', '1', '11', 'OURO']] } });
  ok(n0 === 2 && sv.removidos === 1 && raw.prepare('SELECT rca FROM gerot_rfv_resumo').all().map((x) => x.rca).join() === '11', 'o que sumiu do GEROT sai do D1; leitura vazia nao apaga o mes');
  // 2) +MIX: recomendacao igual nao regrava; mudou = 1; industria que saiu e removida
  const mix = (await imp('functions/api/mix-gap-carga.js')).onRequestPost;
  const rm = new SQ(':memory:');
  rm.exec("CREATE TABLE config_flags (chave TEXT PRIMARY KEY, valor TEXT); INSERT INTO config_flags VALUES ('mix_gap_gravar','on'); CREATE TABLE oportunidades_mix_gap (id INTEGER PRIMARY KEY AUTOINCREMENT, data_snapshot DATE NOT NULL, rca_codigo TEXT NOT NULL, filial_id TEXT NOT NULL, target_cnpj TEXT NOT NULL, id_cliente TEXT, razao_social TEXT, total_universo INTEGER DEFAULT 0, impacto_total_estimado REAL DEFAULT 0, industria TEXT NOT NULL, n_vizinhos_compram INTEGER DEFAULT 0, penetracao_pct REAL DEFAULT 0, impacto_industria REAL DEFAULT 0, produtos_top_json TEXT, vizinhos_compram_json TEXT, updated_at DATETIME, UNIQUE(data_snapshot, rca_codigo, target_cnpj, industria))");
  const em = env(rm), pm = async (b) => (await mix({ request: { url: 'https://x/api/mix-gap-carga', headers: H, json: async () => b }, env: em })).json();
  const M = (dia, ind, imp1 = 9.5) => ({ data_snapshot: dia, rca_codigo: '324', filial_id: 'TCV', target_cnpj: '07680016000131', id_cliente: '8789', razao_social: 'X', total_universo: 8, impacto_total_estimado: 81.56, industria: ind, n_vizinhos_compram: 5, penetracao_pct: 62.5, impacto_industria: imp1, produtos_top_json: '[]' });
  await pm({ linhas: [M('2027-01-04', 'A'), M('2027-01-04', 'B')], clientes_inteiros: true });
  const d2 = await pm({ linhas: [M('2027-01-05', 'A'), M('2027-01-05', 'B')], clientes_inteiros: true });
  const d3 = await pm({ linhas: [M('2027-01-06', 'A', 20)], clientes_inteiros: true });
  const fim = rm.prepare('SELECT industria, data_snapshot d, impacto_industria i FROM oportunidades_mix_gap').all();
  ok(d2.gravados === 0 && d2.iguais === 2, '+MIX: recomendacao igual a da vespera nao e regravada');
  ok(d3.gravados === 1 && d3.sairam === 1 && fim.length === 1 && fim[0].d === '2027-01-06' && fim[0].i === 20, '+MIX: recomendacao que mudou e atualizada e a industria que saiu e removida');
  rm.exec("INSERT INTO oportunidades_mix_gap (data_snapshot, rca_codigo, filial_id, target_cnpj, industria) VALUES ('2027-01-02','324','TCV','07680016000131','A')");
  const lp = await pm({ limpar_antes_de: '2027-01-07' });
  ok(lp.limpo === 1 && rm.prepare('SELECT data_snapshot d FROM oportunidades_mix_gap').all().map((x) => x.d).join() === '2027-01-06', '+MIX: limpeza tira a copia antiga e mantem a vigente');
  // 3) impressoes digitais (hash) nao podem depender de ordem nem de relogio
  const cp = ler('functions/api/cron-ceven-partner.js'), gm = ler('pipeline/gerot_motor_coleta.mjs');
  ok((cp.match(/\.sort\(\)\.join\(','\)/g) || []).length >= 2, 'hash de pedidos e de devolucoes ordena os itens (a Partner muda a ordem)');
  ok(/dias_sem_compra: _d, carga: _c, \.\.\.semHash/.test(gm) && /semHash\.dias_estoque = doisAlg/.test(gm), 'hash do GEROT ignora hora da extracao e contadores que andam com o calendario');
  ok(!/_limpar_mes: mes/.test(gm) && !/devmotivo_primeiro/.test(gm), 'coleta do GEROT nao apaga o mes para regravar');
  // 4) fontes .sql do estudo = modulo publicado
  const { SQL_VISITA, SQL_VENDEDOR_MES } = await imp('functions/_lib/estudo/bases_sql.js');
  const junta = (x) => x.replace(/^\s*--.*$/gm, '').replace(/\s+/g, ' ').trim(), fonte = (f) => { const t = ler(f); return junta(t.slice(t.indexOf('INSERT OR REPLACE')).replace(/^\s*--.*$/gm, '').split(';')[0]); };
  ok(fonte('scripts/analise_cliente_visita.sql') === junta(SQL_VISITA) && fonte('scripts/analise_vendedor_mes.sql') === junta(SQL_VENDEDOR_MES), 'SQL do estudo publicado e igual a fonte em scripts/');
  // 5) TRAVA: gravador novo que regrava sem comparar (INSERT OR REPLACE ou DO UPDATE sem WHERE) nao entra. A base so encolhe.
  const conta = {}, anda = (rel) => { for (const n of readdirSync(join(RAIZ, rel))) { const r = rel + '/' + n; if (statSync(join(RAIZ, r)).isDirectory()) { if (n !== 'node_modules') anda(r); } else if (/\.(m?js)$/.test(n)) {
    const t = ler(r); let q = (t.match(/INSERT OR REPLACE INTO/g) || []).length;
    for (const m of t.matchAll(/DO UPDATE SET/g)) if (!/\bWHERE\b/.test(t.slice(m.index, m.index + 2500).split(/`\s*[),;]|'\s*\)|"\s*\)/)[0])) q++;
    if (q) conta[r] = q; } } };
  ['functions', 'pipeline', 'worker-cron/src', 'analises'].forEach(anda);
  const fBase = join(RAIZ, 'docs/gravadores_base.json');
  if (process.argv.includes('--gravar-base-gravadores')) writeFileSync(fBase, JSON.stringify(conta, null, 1) + '\n');
  const base = JSON.parse(readFileSync(fBase, 'utf8')), passou = Object.keys(conta).filter((k) => conta[k] > (base[k] || 0));
  ok(!passou.length, 'nenhum gravador novo que regrava sem comparar' + (passou.length ? ' -> ' + passou.map((k) => `${k} (${base[k] || 0} -> ${conta[k]})`).join(', ') + '. Use functions/_lib/grava_delta.js' : ` (base: ${Object.values(base).reduce((x, y) => x + y, 0)} em ${Object.keys(base).length} arquivos)`));
}

secao('+MIX: lista do mes todo dia 01, PDV novo entra e troca de vendedor acompanha (Vitorio, 02/01/2027)');
{
  const { montarListaFilial } = await imp('functions/_lib/mix/lista_propria.js');
  const raw = new (require('better-sqlite3'))(':memory:'), DB = d1(raw); DB.batch = async (sts) => { for (const s of sts) await s.run(); };
  raw.exec('CREATE TABLE ceven_api_rota (dia TEXT, filial TEXT, vendedor_id TEXT, codigo_cliente TEXT, cnpj TEXT, latitude REAL, longitude REAL); CREATE TABLE ceven_cliente_produto (filial TEXT, cnpj TEXT, codigo_produto TEXT, fornecedor TEXT, ultima TEXT)');
  const cn = (i) => String(10000000000000 + i), rota = (dia, i, v) => raw.prepare('INSERT INTO ceven_api_rota VALUES (?,?,?,?,?,?,?)').run(dia, 'TBL', v, String(i), cn(i), -25.4 + i / 10000, -49.2);
  for (let i = 1; i <= 4; i++) { rota('2026-12-30', i, '10'); raw.prepare('INSERT INTO ceven_cliente_produto VALUES (?,?,?,?,?)').run('TBL', cn(i), 'P' + i, 'F', '2026-12-20'); }
  const a = await montarListaFilial(DB, 'TBL', '2027-02-01'), b = await montarListaFilial(DB, 'TBL', '2027-02-01');
  rota('2027-02-01', 9, '10'); rota('2027-02-02', 1, '20');
  const c9 = await montarListaFilial(DB, 'TBL', '2027-02-02');
  ok(a.clientes_novos === 4 && b.clientes_novos === 0 && b.linhas === 0, 'dia 01 monta o mes inteiro; repetir nao grava nada');
  ok(c9.clientes_novos === 1 && raw.prepare('SELECT COUNT(*) n FROM mix_lista_mes WHERE cnpj = ?').get(cn(9)).n > 0, 'PDV novo entra na lista no dia seguinte');
  ok(c9.trocaram_vendedor === 1 && raw.prepare('SELECT DISTINCT rca FROM mix_lista_mes WHERE cnpj = ?').all(cn(1)).map((x) => x.rca).join() === '20', 'cliente que trocou de vendedor passa para o vendedor novo');
  const eb = ler('functions/api/estudo-bases.js'), wf = ler('.github/workflows/mix-lista.yml');
  ok(/bloco=mix_lista/.test(eb) && /cron: '50 7 \* \* \*'/.test(wf) && ['ABC', 'API', 'MCD', 'TBE', 'TBL', 'TCA', 'TCG', 'TCV', 'TPA', 'TPH', 'TSJ'].every((f) => eb.includes("'" + f + "'") && wf.includes(f)), 'lista do +MIX agendada todo dia nas 11 filiais (principal e reserva)');
}

secao('Liga pausada (Vitorio, 02/01/2027: "nos nao teremos liga"): rotinas param, TV de venda segue');
{
  const { ligaPausada } = await imp('functions/_lib/liga_pausa.js');
  const raw = new (require('better-sqlite3'))(':memory:'); const env = { DB: d1(raw), MONITORIA_CRON_KEY: 'k' };
  const semTab = await ligaPausada(env);
  raw.exec("CREATE TABLE config_flags (chave TEXT PRIMARY KEY, valor TEXT); INSERT INTO config_flags VALUES ('champions_encerrada','2026-12-18 18:00')");
  const on = await ligaPausada(env), R1 = [];
  for (const [f, q] of [['acao-especial', '?rodar=1'], ['bola-cheia', '?rodar=1'], ['cron-fechamento-dia', ''], ['cron-semana-invicta', '']]) {
    const m = await imp('functions/api/' + f + '.js');
    R1.push((await (await m.onRequestGet({ env, request: { url: 'https://x/api/' + f + q, headers: { get: (n) => (n === 'x-chave' ? 'k' : null) } } })).json()).status);
  }
  raw.exec("UPDATE config_flags SET valor = 'off'"); const off = await ligaPausada(env);
  ok(!semTab && on && !off, "chave champions_encerrada pausa; 'off' religa; erro de banco nao pausa");
  ok(R1.every((x) => x === 'LIGA_PAUSADA') && /grava'\) === '1' && !u\.searchParams\.get\('dia'\) && await ligaPausada/.test(ler('functions/api/liga-clube.js')), 'acoes, Bola Cheia, fechamento, Semana Invicta e lances param na rodada automatica: ' + R1.join());
  ok(/!\(await ligaPausada\(env\)\)/.test(ler('functions/api/vigia-fontes.js')) && ['totais-dia', 'metas-mes', 'tv-vendedor', 'tv-mostra'].every((f) => !ler('functions/api/' + f + '.js').includes('ligaPausada')), 'vigia nao alarma Liga pausada e as telas de venda da TV nao dependem da Liga');
}

secao('TV e Matriz sem Liga (Vitorio, 02/01/2027: "sem lances e sem pontuacao"): so venda, meta, pedidos, visitas e supervisores');
{
  const an = ler('public/animacoes/tv-animacoes.js'), W = {}, doc = { getElementById: () => null, createElement: () => ({ style: {} }), addEventListener() {}, head: { appendChild() {} }, body: { appendChild() {} } };
  const a = an.indexOf('window.PAINEIS_OPCOES = [['), b = an.indexOf('window.painelSeletorHtml = function'); W.SEM_LIGA = true;
  new Function('window', an.slice(a, b))(W);
  ok(an.includes('window.SEM_LIGA = true;') && W.PAINEIS_PADRAO.join() === 'meta,justificativas,digitado,pedidos' && !/gol|penal|cart|lance|alerta/i.test(JSON.stringify(W.PAINEIS_OPCOES)), 'quadros do Painel: nenhuma opcao de lance');
  ok(W.painelSlotsValidos(['penaltis', 'gols', 'alertas', 'digitado']).join() === 'meta,justificativas,pedidos,digitado', 'quadro antigo salvo no navegador (penaltis, gols) vira quadro de venda, sem repetir');
  const h = { esc: String, brl: (x) => 'R$' + x, nome: (v) => v.nome, zerado: (v) => !v.dig }, vs = [{ nome: 'A', meta: 100, fat: 50, pend: 20, dig: 1, cl: [{ nome: 'C1', pedidoHoje: { num: '9', valor: 30 } }] }, { nome: 'B', meta: 100, fat: 60, pendente: 30, dig: 0 }];
  const m = W.painelVendaBlocoHtml('meta', vs, h, 'h2'), p = W.painelVendaBlocoHtml('pedidos', vs, h, 'h2'), z = W.painelVendaBlocoHtml('semvenda', vs, h, 'h2');
  ok(m.indexOf('90%') > 0 && m.indexOf('90%') < m.indexOf('70%') && p.includes('C1') && p.includes('R$30') && z.includes('>B<') && !z.includes('>A<'), 'meta = faturado + carteira; pedidos do dia e sem venda saem do dado lido');
  for (const f of ['public/tvapp.html', 'public/matrizapp.html']) {
    const t = ler(f).replace(/\r\n/g, '\n');
    ok(['async function registraLances(cands)', 'function enfileira(novos)', 'function liberaEspera()', 'function confereLanceAuto()', 'async function checaBolaCheia()', 'async function checaBolaCheiaAS()', 'async function gatilhoSup()', 'async function processa()'].every((x) => new RegExp(x.replace(/[()]/g, '\\$&') + ' \\{\\n  if \\(SEM_LIGA\\)').test(t)), f + ': nenhum lance, VAR ou Bola Cheia abre na tela');
    ok(!/id="(bmenu|mtest|btnLinkRegulamento|badgeSextaMaluca|brev)"|href="\/championstriunfante"/.test(t), f + ': sem botao da Liga');
  }
  ok(/if \(SEM_LIGA\) return renderRankVenda\(stats\)/.test(ler('public/matrizapp.html')), 'Matriz: ranking por % da meta, sem score');
  const { onRequestPost } = await imp('functions/api/tv-lances.js'); const raw = new (require('better-sqlite3'))(':memory:');
  raw.exec("CREATE TABLE config_flags (chave TEXT PRIMARY KEY, valor TEXT); INSERT INTO config_flags VALUES ('champions_encerrada','2026-12-18 18:00')");
  ok(/await ligaPausada\(env\)\) return resp\(\{ novos: \[\], ignorado: 'liga_pausada'/.test(ler('functions/api/tv-lances.js')) && typeof onRequestPost === 'function', 'servidor nao grava lance enquanto a Liga esta pausada');
}

console.log(`\nRESULTADO: ${total - falhas} de ${total} verificacoes OK` + (falhas ? ` | ${falhas} FALHARAM` : ''));
process.exit(falhas ? 1 : 0);