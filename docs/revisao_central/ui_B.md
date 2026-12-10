# Parecer ui_B — revisão visual tela por tela (10/12/2026)

Método: cópia das 14 abas + casca no rascunho, login escondido, prints no Chrome headless em 1366×800 e em iframe de 390×844. Sem dados (sem /api), então avaliei a estrutura, o estado vazio e o estado de erro, que são justamente o que o usuário vê quando algo falha. MONITOR.IA não abriu no headless; avaliei pelo código.

## 1. Nota: 4/10
A casca (centraljota.html) está boa: barra escura, menu ☰ no celular, botões tipo pílula consistentes. Só que, dentro do iframe, cada aba parece um produto diferente. Contei **quatro linguagens visuais**:
- (a) **claro, azul corporativo**: contatos.html (fundo #f3f5fa, botão azul #1a6fd0, header branco), divergencias.html e mix.html;
- (b) **escuro "slate"**: estudo, estudo-vendedores, justificativas, cerebro, custos-d1 e meu-jota;
- (c) **escuro "NASA"**: saude.html (gradiente radial, título em caixa alta) e supervisores.html (relógio gigante);
- (d) **"gamer"**: gestao-equipe.html (Chakra Petch, JetBrains Mono, brilho ciano).

Encontrei 7 famílias de fonte e nenhuma usa o vermelho da marca (#c8102e); o título da casca é verde (#22c55e). Também tem login dentro do login e estado de erro que mostra "0" como se fosse número.

## 2. Os 10 problemas mais graves
1. **Sem dado aparece como 0 verde.** Em supervisores.html, com a API fora, os KPIs "Pendentes hoje / Fizeram o compromisso / Iniciaram a rota" mostram **0 em verde**, e a lista embaixo traz "Falha de comunicação" em vermelho. Na prática, isso inventa dado. **Correção:** o valor inicial passa a ser "—", com o rótulo "sem dado" em cinza. O verde/vermelho só entra depois de a resposta ok. Custos-d1 já usa "-" (linha 35), mas sem o rótulo; vale padronizar.
2. **Segunda senha dentro da Central.** contatos.html:1239 ("Senha da Diretoria"), gestao-equipe.html:591 ("Identificação da Equipe", com filial + nome) e divergencias.html:43 (nome + senha em linha) pedem identificação de novo, e cada uma com um visual diferente. **Correção:** a casca passa o token por postMessage/sessionStorage e as abas escondem o próprio login quando estão em `window.top !== window`.
3. **Tema claro × escuro alternando entre abas.** Ao passar de JOTA (claro) para Equipe (escuro) e depois para Divergências (claro), a tela inteira pisca. **Correção:** tema único escuro, herdado da casca. Contatos tem botão "Tema", que deve ler o tema da casca.
4. **Cabeçalho duplicado e "mini-sites" dentro do iframe.** contatos.html tem logo "J", subtítulo, "Tema / Sala de Controle (NASA) / Atualizar" e mais 10 abas internas. saude.html tem links para Gestão de Equipe, Central do JOTA, Custos e Divergências, ou seja, a navegação da casca repetida. No celular, o header do contatos ocupa 175 px antes do conteúdo. **Correção:** dentro da Central, esconder o header próprio (`body.embed header{display:none}`) e deixar só o título da página + subnavegação.
5. **Filtros sem padrão e quebrando em 4–5 linhas no celular.** estudo-vendedores.html:48 começa com um `<select id="mes">` **vazio e sem rótulo**, e 7 botões de filtro rápido ocupam 240 px de altura em 390 px. Justificativas mistura select com "Ver por:" e botões. Mix tem selects vazios em "Quem usa mais". **Correção:** barra de filtros padrão (item 3.2) com no máximo 2 controles visíveis no celular e o resto em "Filtros (n)".
6. **Títulos inconsistentes.** Cada aba usa uma variante: "CEVEN · SALA DE CONTROLE V2" (caixa alta, com versão), "Telemetria de Custos D1 e Ritmo de Lances" (ciano, 22 px), "Uso do +MIX" (preto, 26 px), "Vendedores" (16 px, inline com filtros), "Divergências de cadastro" (sem emoji). O nome no menu também diverge do título: "Custos" × "Telemetria…", "Sala de Controle" × "CEVEN · Sala de Controle v2", "Vendedores (estudo)" × "Vendedores". **Correção:** o título da página = nome no menu, em 20 px/700, sem versão e sem "CEVEN ·".
7. **Relógios e "atualiza a cada 15 s" competindo.** saude e supervisores mostram relógio de 24–30 px no canto, o que é coisa de TV e não de painel. **Correção:** trocar por "atualizado 14:37" pequeno, na linha do subtítulo, igual em todas as telas.
8. **Mensagens de erro e carregamento soltas.** "Não consegui ler os dados agora" (divergências, texto preto puro), "Failed to fetch" em inglês (saude), "Carregando…" centralizado (cerebro), "carregando..." minúsculo (justificativas) e cartões vazios só com contorno (justificativas). **Correção:** um componente único de estado (carregando com esqueleto / sem dado / erro com "Tentar de novo"), sempre em português e sem texto técnico.
9. **Textos explicativos longos acima do conteúdo.** cerebro.html coloca um parágrafo de 14 linhas antes de qualquer dado no celular, divergencias tem 2 parágrafos e mix tem um parágrafo entre gráficos. **Correção:** uma linha de subtítulo + link "Como funciona" que abre a explicação (details/modal).
10. **Botões e chips com 5 estilos.** Pílula cinza (casca), pílula branca com borda (mix), retângulo escuro (vendedores, justificativas), botão com brilho em gradiente (gestão) e link sublinhado "← estudos" (vendedores). Cores de ação primária: azul #1a6fd0, ciano #38bdf8, azul #2563eb e verde. **Correção:** três tipos só. Primário (vermelho marca #c8102e, um por tela), secundário (contorno), chip de filtro (pílula; o ativo é preenchido). Remover "← estudos", que a casca já resolve.

## 3. Proposta: layout-padrão de página (dentro da casca)

**3.1 Cabeçalho da página** (altura 56 px; no celular, 2 linhas no máximo)
- Linha 1: título (igual ao menu, 20 px/700) à esquerda e uma ação primária opcional à direita (ex.: "Atualizar").
- Linha 2: subtítulo de 1 linha em cinza 13 px ("Brasil · 11 filiais · atualizado 14:37"). Sem emoji no título (o emoji fica só no menu), sem relógio e sem link para outras abas.

**3.2 Barra de filtros** (sticky abaixo do cabeçalho)
- Ordem fixa: **Período → Filial → Supervisor → Vendedor (busca) → chips rápidos**.
- Todo select tem rótulo e valor padrão visível (nunca vazio).
- Celular: Período + Filial visíveis e "Filtros (n)" abrindo uma folha inferior; os chips rolam na horizontal numa única linha.
- Mesmos nomes em toda aba: "30 dias", "Brasil (11 filiais)", "Todos os supervisores".

**3.3 Faixa de KPIs**
- 2 a 4 cartões. Desktop em grade de 4; celular em 2×2. O número fica em 28 px/700 e o rótulo em 12 px em caixa normal (não em CAIXA ALTA como no custos-d1).
- Estado sem dado: "—" + "sem dado". A cor de status só aparece com dado real e com a régua explícita.

**3.4 Conteúdo**
- Cartões com raio de 12 px, padding de 16 px e título de seção em 15 px/600. Seção "rótulo ciano em caixa alta" (mix) não se usa.
- Tabelas: cabeçalho fixo, números alinhados à direita com tabular-nums, pessoa sempre "436 - Nome", linha clicável com ›. No celular (< 600 px), a tabela vira lista de cartões (nome + 2 números + ›), nunca rolagem horizontal escondida.
- Abas internas (mix, contatos): controle segmentado abaixo dos filtros, com rolagem horizontal no celular.

**3.5 Estados**: um componente só para carregando (esqueleto), vazio ("Nada hoje" + motivo) e erro ("Não consegui ler agora · Tentar de novo").

**3.6 Espaçamento**: escala de 4/8/12/16/24; margem de página de 16 px no celular e 24 px no desktop; largura máxima de conteúdo de 1280 px. Os tokens de cor e fonte ficam com o ui_A; aqui a exigência é que todas as abas os importem de um único `central.css`.

**Mapa de migração por grupo**: estudo, estudo-vendedores, justificativas, cerebro e meu-jota já estão perto do padrão e só precisam do cabeçalho e dos filtros. Supervisores, saude e custos-d1 precisam tirar o relógio, a caixa alta e o "0". Contatos, divergencias e mix precisam trocar para o tema escuro e perder o header próprio. Gestão-equipe é a maior reforma (fontes e brilho).

## 4. As 3 primeiras ações
1. **Hoje:** trocar todo "0"/"-" inicial por "— sem dado" (supervisores, custos-d1) e remover os logins internos quando a tela está dentro da casca (contatos, gestao-equipe, divergencias).
2. **Semana 1:** criar `public/central.css` com cabeçalho, barra de filtros, KPI, cartão, tabela→lista e estados, aplicando a classe `embed` quando estiver em iframe. Migrar primeiro as 5 telas do grupo "slate".
3. **Semana 2:** passar contatos, divergencias e mix para o escuro e unificar os nomes (menu = título), depois reformar gestao-equipe. Conferir com prints de 390/1366 de todas as abas antes de publicar.
