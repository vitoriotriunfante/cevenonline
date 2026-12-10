# qa_A — QA funcional da Central JOTA (10/12/2026)

## 1. Nota: 5,5 / 10
O Início é cuidadoso ("sem dado" quando o fetch falha, `hm()` com fuso de São Paulo). Mas um JSON incompleto da API trava o painel inteiro. Faltas de dado viram **0** em vários pontos, o que é proibido pela regra "nunca inventar". As datas "de hoje" são calculadas em UTC no SQLite, e a mesma métrica sai de fontes diferentes conforme a tela. As abas filhas não tratam erro de rede: a tela fica em "carregando…".

## 2. Os 10 problemas mais graves
1. **Início fica em branco com resposta parcial**: `public/centraljota.html:142-168,187`. O código usa `m.ultima_resposta_em`, `m.dia.pessoas`, `c.adocao.map`, `p.monitoria_hoje` e `cu.dias[0]` sem conferir se existem. Se `central-resumo` devolver `c` sem `mensagens`/`pendencias`/`adocao`, `carregarInicio()` lança um TypeError, nenhum card é desenhado e a faixa fica parada. *Reproduzir:* mockar `/api/central-resumo` com `{}`. *Correção:* colocar cada card num `try{}` próprio que, no `catch`, empurra um card vermelho "sem dado (erro ao ler)"; e usar `c.adocao||[]`, `(c.mensagens||{}).dia||{}`.
2. **Percentual 0% inventado**: `functions/api/central-resumo.js:49,52`. Se o faturado faltar e a meta existir, `pct_meta` dá `undefined/meta` → NaN (ou 0 quando o total é parcial). No `pior`, `x.tend` null resulta em `null/meta = 0`, e a filial **sem dado** aparece como "pior, 0,0%". *Correção:* `pct_meta: tot.meta && tot.fat!=null ? ... : null`, e `porFilial.filter(x=>x.meta && x.tend!=null)`.
3. **Sala de Controle troca "sem dado" por 0**: `functions/api/saude.js:206-210`. Uma filial sem GEROT recebe `meta_fat/faturado/positivados = 0`, a tabela mostra R$ 0 e o TOTAL some a filial em silêncio. *Correção:* devolver `null` quando `!g`. Em `public/saude.html:119-121`, `brl(null)` mostra "sem dado", e o TOTAL indica "(10/11 filiais)".
4. **"Hoje" em UTC**: `central-resumo.js:25,73` compara `substr(quando,1,10)` (bot_msgs é gravado com `CURRENT_TIMESTAMP`, ou seja, UTC) com `hoje` de SP. O custo usa `date('now')`. Das 21h às 24h de Brasília, as mensagens e as leituras do D1 contam para o dia seguinte. Acontece o mesmo em `estudo-vendedores.js:197` (`hojeISO` em UTC, que desloca "dias sem compra" em 1 dia à noite) e nos `date('now','-60 days')` (linhas 64,188-240). *Correção:* `substr(datetime(quando,'-3 hours'),1,10)` e `date('now','-3 hours')`. Usar o helper `R.hojeSP()` em toda a API.
5. **Mesma métrica, duas fontes**: o "Faturado do mês" do Início vem de `gerot_filial_mes` (`central-resumo.js:24`). O da Sala de Controle vem da soma de `gerot_vendedor_mes` (`saude.js:71,207`). Com a meta acontece o mesmo, e o próprio saude.js compara os dois ("Metas batem"). Já o Início, ao clicar em "Vendas do mês", abre a Sala, que mostra outro número. Os percentuais também divergem: Início 1 casa (`pc`), Estudo de Vendedores arredonda para inteiro (`estudo-vendedores.html:66`). *Correção:* uma só função de fatos (`_lib/fatos`) para faturado/meta/positivação, usada por todas as APIs; um formatador `pct()` único em `public/regras.js`.
6. **"Clientes +30 dias sem compra" inventado**: `estudo-vendedores.js:199`. `c.dias_sem_compra == null` entra como "> 30 dias". Cliente sem dado vira cliente parado. *Correção:* separar em "sem histórico" e não ordenar junto.
7. **Abas filhas sem tratamento de erro**: `estudo-vendedores.html:64`, `justificativas.html:53` e `estudo.html:45` fazem `fetch().then(r=>r.json())` sem `catch` e sem checar `r.ok`. Um 500/502 (HTML) ou queda de rede gera uma rejeição não tratada, e a tela fica em "carregando…" ou vazia. *Correção:* `api()` com `if(!r.ok) return {erro:'HTTP '+r.status}` e `.catch(()=>({erro:'sem conexão'}))`, mais uma mensagem visível com o botão "tentar de novo".
8. **Código sem nome**: em `justificativas.html:80`, quando o vendedor não está em `D.vend`, o rótulo vira "TBL · 436 - ". Em `estudo-vendedores.html:104`, `Number(v.rca)` com rca nulo mostra "NaN - …". *Correção:* `${rca} - ${nome || 'sem nome na Gestão'}`, e filtrar/rotular rca nulo como "sem código".
9. **"Converse comigo": seletor de pessoa inacessível**: `centraljota.html:211,214,239`. `#cvQuem` nasce `hidden` e nunca é mostrado. `cv.quem` já começa preenchido ("você"), por isso a checagem "Escolha primeiro quem está perguntando" nunca dispara e o foco vai para um input oculto. Além disso, `cv.ant.push(p)` (l.244) roda mesmo quando a resposta falhou, e a pergunta com erro entra no contexto seguinte. *Correção:* um botão "Responder como…" que tira o `hidden` de `#cvQuem`, e o `push` só depois de `r.resposta`.
10. **Clique no card não atualiza o menu, e a faixa tem regex quebrada**: `card()` (l.122) chama só `mostrar()`, sem `marcaMenu()`, e no celular o botão ☰ continua dizendo "Início". Na l.184, `/^S+s/` perdeu as barras (deveria ser `/^\S+\s/`), então a faixa repete os emojis e não tira o ícone. *Correção:* `onclick="mostrar('x');marcaMenu('x')"` e a regex corrigida.

Menores: `centraljota.html:135` mostra "nos undefined dias úteis" e "R$ sem dado/dia" no último dia útil, quando o texto deveria ser "último dia útil". `divergencias.html:133` faz `pct(l.fat_mes + pendente)` com fat_mes null, o que dá 0%. A aba **Meu JOTA** pede uma senha própria (`meu_jota`, `meu-jota.html:40`) dentro da Central, um segundo login sem aviso. O relógio da faixa (l.186) usa o fuso do aparelho, sem `timeZone:'America/Sao_Paulo'`.

## 3. Padrões funcionais obrigatórios (todas as telas)
- **Ausência ≠ zero:** a API devolve `null` quando falta dado. A tela mostra "sem dado". Proibido `|| 0` em métricas de negócio; só vale para contagens de eventos.
- **Divisão:** sempre por um helper `div(a,b)` que devolve null se `a==null || !b`.
- **Fuso:** o D1 grava em UTC. Toda comparação de "dia" usa `datetime(x,'-3 hours')` e toda exibição usa `timeZone:'America/Sao_Paulo'`. Um helper só, em `regras.js`.
- **Fetch:** wrapper único com `r.ok`, `catch`, timeout de 15 s e estados "carregando / erro + tentar de novo / vazio".
- **Render resiliente:** cada bloco/card dentro de `try`. A falha de um não derruba os outros.
- **Pessoa:** sempre `codigo - Nome`, com o fallback "sem nome na Gestão".
- **Uma métrica, uma fonte:** um catálogo de métricas (rótulo, fonte, casas decimais), usado pelas APIs e pelos formatadores.

## 4. Checklist de regressão por tela
- **Início:** API com `{}`, 500 e offline mostra cada card "sem dado", e a faixa vermelha atualiza. Uma filial sem tendência não aparece em "Piores". Às 22h BRT, "mensagens hoje" e "custos hoje" pertencem ao dia correto. Clicar em cada card abre a aba certa e o ☰ mostra o nome dela. Não aparecem NaN/undefined no HTML (`document.body.innerText` sem "NaN|undefined|null").
- **Converse comigo:** escolher a pessoa, perguntar, Copiar, Enviar no WhatsApp com o número; uma resposta com erro não entra em `anteriores`.
- **Sala de Controle:** filial sem GEROT aparece "sem dado"; o TOTAL informa a cobertura; o faturado é igual ao do Início.
- **Vendedores (estudo):** rca nulo, vendedor sem nome, mês sem dados, API 500, abrir a ficha por `#TBL-436`, 30 dias sem compra × sem histórico.
- **Justificativas:** os 4 níveis, vendedor fora da Gestão, filtro de motivo, períodos de 7/30/60 dias, API offline.
- **Equipe / Divergências:** gravar com a senha certa e com a errada; fat_mes nulo; a fila de pendentes.
- **MONITOR.IA / Cérebro / Estudos / +MIX / Supervisores / Custos / Meu JOTA:** carregar sem rede, sem senha, com lista vazia; testar cada botão de ação (precisa ter efeito visível ou mostrar erro); a atualização automática de 2 min não perde o que está sendo digitado.
- **Geral, em 390 px:** sem rolagem horizontal; cada aba abre pelo `#hash` direto.

## 5. As 3 primeiras ações
1. Blindar `carregarInicio()` (try por card) e o wrapper `api()` das abas filhas (itens 1 e 7).
2. Trocar `0`/`NaN` por `null` em `central-resumo.js` e `saude.js` (itens 2, 3 e 6), e unificar a fonte do faturado/meta (item 5).
3. Corrigir o fuso "hoje" nas queries SQL (item 4) e ligar o seletor de pessoa do "Converse comigo" (item 9).
