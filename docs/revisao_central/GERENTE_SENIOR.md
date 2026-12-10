# Central JOTA: consolidação do gerente sênior (10/12/2026)

Base: o briefing, os 12 pareceres, `docs/CENTRAL_JOTA_REFORMULACAO.md` e o CLAUDE.md. Os pontos decisivos foram conferidos direto no código (`public/centraljota.html`, `functions/api/central-resumo.js`, `functions/api/saude.js`, `divergencias.html`, `custos-d1.html`, `estudo-vendedores.*`, `app-jota-sw.js`). Não acessei banco nem API.

## 1. Notas

**Nota consolidada da Central hoje: 4,5/10.** A casca e o Início estão razoáveis: "sem dado" nos cards, fonte e hora visíveis, menu ☰. As 13 abas, porém, são produtos separados (4 linguagens visuais, logins repetidos, nenhum tratamento de erro de rede), e há pelo menos 5 lugares em que a ausência de dado vira 0, o que fere a regra inviolável.

| Parecer | Nota dada | Qualidade do parecer | Comentário (o que eu conferi) |
|---|---|---|---|
| qa_A | 5,5 | **9/10, o melhor** | Confirmei `pior` com `tend` nulo virando 0% (central-resumo.js:52), `saude.js:206-210` devolvendo 0 para filial sem GEROT, `dias_sem_compra==null` contado como ">30" (estudo-vendedores.js:200), `cv.ant.push` mesmo com erro (l.244) e `date('now')` em UTC (l.72-73). Achados reais, todos com linha. |
| ux_B | 5,5 | 8,5 | "Converse comigo" confirmado: `cv.quem` já nasce `{nome:'você',papel:'diretoria'}` (l.215) e `#cvQuem` nunca perde o `hidden`. `replaceState` (l.76/79) e `location.reload` (l.94) também conferem. |
| dataviz_B | 4,5 | 8 | `brl=(Number(x)||0)` (divergencias:52) e `(x||0)` (custos-d1:95-115) confirmados. A proposta de tabela→cartão é a mais aplicável. |
| mobile_A | 5 | 8 | SW vazio confirmado (`fetch` sem `respondWith`), `scope:'/centraljota'` (l.200) e `100vh` (l.10). A decisão "não fazer SPA agora" está correta. Exagera um pouco no custo de memória dos iframes, sem ter medido. |
| mobile_B | 4 | 7,5 | "0 @media" em gestao-equipe/monitoria/cerebro confirmado. Fotos sem dados limitam o alcance, e ele declara isso. |
| ui_A | 4 | 7 | `#c8102e` aparece 0 vezes na casca e no contatos (confirmado). O DS é bom, mas a barra inferior e o tema único são opinião apresentada como fato. |
| ui_B | 4 | 7,5 | Achou o "0 verde" no supervisores e os logins duplicados. Mapa de migração por grupo útil. |
| dataviz_A | 4,5 | 7 | "Verde em card sem limite" confirmado (`cor:'v'` fixo na Adoção, l.160). Propõe custo em US$ "se a tarifa estiver no código". Cuidado: isso só pode entrar se a fonte for citada. Bullet/sparkline estão certos, mas não são prioridade. |
| ux_A | 4 | 7 | Boa IA por papel. Exagera ao propor fundir Pessoas/ficha única já: é refatoração de semanas, e gerente/supervisor ainda não usam. |
| qa_B | 5 | 7 | Contrastes calculados com método. Erro de escopo: `mobile.html`/`passaporte-jota.html` são Projeto A (TV), não Central. |
| writing_A | 5 | 7,5 | Renomeação concreta. Alguns nomes que propõe ("Saúde dos dados") colidem com os de ui_A/ux_A; está resolvido abaixo. Falta confirmar o significado de TMF, e ele mesmo reconhece isso. |
| writing_B | 5 | 6 (fora do escopo) | Bom texto, mas mexe em `functions/_lib/monitoria/*`, que é voz do WhatsApp (Projeto B/JOTA proativo). Não entra neste plano: vai como trilha separada, só com ordem do Vitório. |

## 2. Consensos e conflitos

**Consensos (3 ou mais pareceres):**
- Ausência de dado vira 0 ou "0 verde" (qa_A, dataviz_B, ui_B, writing_A).
- Um CSS comum com tokens (ui_A, ui_B, mobile_A, mobile_B, qa_B).
- Um formatador único (dataviz_A, dataviz_B, qa_A, mobile_A).
- `api()` com erro, timeout e "Tentar de novo" (ux_B, qa_A, mobile_A, writing_A).
- Recarga de 2 min sem `reload` e filtros guardados no hash (ux_B, mobile_A, qa_A).
- Tabelas largas viram cartão no celular (dataviz_B, mobile_B, ui_A, ui_B).
- Logins repetidos dentro da casca (ui_B, mobile_A, qa_A).
- O vermelho da marca não aparece (ui_A, ui_B, mobile_B).
- Bug do "Converse comigo" (ux_B, qa_A).
- Card do Início não chama `marcaMenu`, é `div` e tem a regex `/^S+s/` quebrada (ux_B, qa_A, qa_B).

**Conflitos e minha decisão:**
- **Barra inferior x ☰:** fico com a barra inferior de 4 itens + "Mais" no celular (Início, Conversar, Equipe, Alertas). O ☰ atual obriga a rolar 15 itens; a barra deixa os destinos diários a 1 toque. No desktop: barra superior agrupada.
- **Iframes x SPA:** ficam os iframes, com LRU de 3, `atualizar()` no lugar de `reload` e `central.css`/`central.js`. Uma SPA agora arrisca as regras de negócio que estão dentro de 530 KB de telas. A fase C do mobile_A fica para depois.
- **Tema claro x escuro:** um tema só, o escuro, para toda a Central (contatos, divergências, mix e meu-jota migram). Claro opcional via `[data-tema=claro]` só depois. É decisão do dono (seção 5).
- **Nomes das abas:** cada aba recebe o nome da tarefa. Início · Conversas · Equipe · Divergências (até fundir) · Alertas (MONITOR.IA) · Regras dos alertas · Estudos · Vendedores · +MIX · Supervisores · Justificativas · **Saúde do sistema** · Custo do sistema · Minhas tarefas. "JOTA" passa a ser o nome do assistente, não de uma aba. Fusões (Pessoas única, Divergências dentro de Equipe) ficam para a Onda 3.
- **Três nomes de arquivo propostos** (jota-ds.css, central.css, base-mobile.css, tema.css): fica **um** arquivo, `public/central.css`, mais `public/central.js` (api, fmt, estados, "436 - Nome", glossário).
- **Piso de fonte (12, 13 ou 14 px):** 12 px para metadado, 14 px para corpo e 16 px em campos. Segue a régua (texto ≥14), com exceção só para legenda.

## 3. Riscos que ferem regra inviolável (confirmados no código)

1. **Filial sem dado vira "pior, 0,0%"** no Início: `central-resumo.js:52` (`x.tend/x.meta` com tend nulo). Pelo mesmo caminho, `pct_meta` vira 0 se `fat` for nulo (l.49).
2. **Sala de Controle: filial sem GEROT vira R$ 0** e entra no TOTAL calado (`saude.js:206-210`).
3. **`|| 0` em métricas exibidas:** `divergencias.html:52-53,133` e `custos-d1.html:95-115`. Nulo aparece como "R$ 0,00" ou "0".
4. **Cliente sem histórico contado como "+30 dias sem compra"** (`estudo-vendedores.js:200`).
5. **"Hoje" em UTC:** `date('now')` em `central-resumo.js:72-73`; `substr(quando,1,10)` sobre bot_msgs (insert sem `quando`, portanto default do banco, provavelmente UTC; confirmar no schema). Das 21h às 24h, o dado cai no dia seguinte.
6. **"Converse comigo" responde sempre como diretoria** (`centraljota.html:215`, `#cvQuem` sempre `hidden`). O botão WhatsApp então manda a visão da diretoria para quem for escolhido no wa.me. Não é dado inventado, mas é dado de outra pessoa.
7. **KPIs do supervisores nascem "0" verde** antes ou sem resposta da API (ui_B; conferir no Onda 0).
8. **Cor sem regra:** Adoção, Champions e Custos verdes fixos (`cor:'v'`). Isso fere a régua item 3.

## 4. Plano em ondas

**Onda 0: dado e bugs (1 dia, cerca de 8 h)**

| # | Item | Arquivo | h | Aceite |
|---|---|---|---|---|
| 0.1 | `null` em vez de 0 em `pior`/`pct_meta` | functions/api/central-resumo.js | 0,5 | Teste com mock de filial sem tend: filial não aparece em "Piores" |
| 0.2 | Filial sem GEROT = null; TOTAL mostra "(10/11 filiais)" | saude.js, saude.html | 1 | Mock sem 1 filial → "sem dado" na linha, cobertura no TOTAL |
| 0.3 | Remover `|| 0` de métricas | divergencias.html, custos-d1.html, supervisores.html | 1 | `innerText` sem "R$ 0,00" para campo nulo |
| 0.4 | "sem histórico" separado de ">30 dias" | estudo-vendedores.js | 0,5 | Teste unitário com dias nulos |
| 0.5 | Fuso SP em SQL (`datetime(x,'-3 hours')`, `date('now','-3 hours')`) | central-resumo.js, estudo-vendedores.js | 1,5 | Teste fixando 22h BRT: conta no dia certo |
| 0.6 | Converse comigo: `quem=null`, chip "Respondendo como…" visível, `push` só com resposta | centraljota.html | 1 | Sem escolha, Enviar fica bloqueado; print 390 |
| 0.7 | `card()` → `<button>` + `marcaMenu`; regex `/^\S+\s/` | centraljota.html | 0,5 | Tab chega ao card; ☰ mostra a aba aberta |
| 0.8 | Cor neutra para card sem limite | centraljota.html | 0,5 | Adoção, Champions e Custos em cinza |
| 0.9 | `api()` com `r.ok`/catch/timeout nas abas filhas | estudo-vendedores, justificativas, estudo | 1,5 | Mock 500/offline → "Não consegui carregar… Tentar de novo" |
| 0.10 | Teste automatizado "sem NaN/undefined/null" | testes/rodar_testes.mjs | 1 | Roda nas 14 telas com mock `{}` |

**Onda 1: fundação (4 a 5 dias, cerca de 32 h)**
- `public/central.css` (tokens de cor de ui_A com os contrastes corrigidos de qa_B, marca `#c8102e`, `:focus-visible`, base mobile de mobile_B, `.tabela-rolagem`/`.tabela-cartao`, cabeçalho, filtros e KPI de ui_B): 10 h. Aceite: grep `#[0-9a-f]{6}` fora do css = 0 nas telas migradas.
- `public/central.js`: `api()`, `fmt` (brl, pct, int, data e hora com `America/Sao_Paulo`, "—"→"sem dado"), `pessoa(rca,nome)` com fallback "sem nome na Gestão", estados carregando/vazio/erro e contrato `atualizar()`: 8 h. Aceite: testes unitários de fmt com null/NaN.
- Casca: LRU de 3 iframes, `atualizar()` no lugar de `reload`, `visibilityState`, filtros no hash, `pushState`/`popstate`, `100dvh` + safe-area: 6 h. Aceite: Voltar do Android volta de aba; filtro sobrevive a 2 min.
- Login único: as abas escondem o próprio login em iframe (contatos, gestao-equipe, divergências, meu-jota): 4 h.
- SW com offline.html (nunca cacheia `/api`) + `/api/version` na casca: 4 h.

**Onda 2: navegação e telas prioritárias (cerca de 5 dias)**
- Menu agrupado + barra inferior + nomes novos (centraljota.html `ABAS`): 4 h.
- Cada alerta e card do Início leva à causa com hash: 4 h.
- Telas na ordem de uso: Conversas (contatos, escuro e sem header próprio) 10 h · Vendedores (cartão <640 px, select de ordenação, linha de total) 6 h · Justificativas 4 h · Alertas/MONITOR.IA (jargão fora, @media, barras com rótulo) 5 h · Saúde do sistema 4 h. Aceite de cada uma: checklist da seção 6.

**Onda 3: resto (cerca de 5 dias)**
Equipe (gestao-equipe, maior reforma: fontes e @media) 10 h · +MIX (minmax(0), 24 tabelas) 8 h · Supervisores, Custos, Regras, Estudos e Minhas tarefas 2 a 3 h cada · glossário "?" 3 h · ícones SVG e mascote em vazio/login 4 h · bullet/sparkline no Início e na ficha 6 h · fusões (Pessoas, Divergências dentro de Equipe) só depois do teste de 5 tarefas do ux_A.

## 5. Decisões do Vitório (máximo 5)

1. **Tema único escuro na Central?** Recomendo sim; o claro fica opcional depois.
2. **Navegação no celular: barra inferior (Início, Conversar, Equipe, Alertas, Mais) ou manter ☰?** Recomendo a barra.
3. **Nomes das abas** (lista da seção 2). Recomendo aprovar como está; confirmar o que é "TMF".
4. **Login por cookie com perfil (diretoria, analista, gerente, supervisor) antes de abrir para gerentes?** Recomendo sim; até lá, ninguém além da diretoria entra.
5. **Reescrever a voz do JOTA no WhatsApp (writing_B: tirar "A diretoria acompanha", "❌", imperativos)?** É Projeto B. Recomendo uma trilha separada, curta, começando por `planos.js`.

## 6. Definição de "pronto" (toda tela)

- [ ] Importa `central.css` e `central.js`; nenhuma cor, fonte ou raio solto
- [ ] Nenhum número sem fonte e hora; ausência = "sem dado" (teste com mock `{}` sem NaN/undefined/null/"R$ 0,00" falso)
- [ ] Datas e "hoje" no fuso de SP (API e tela)
- [ ] Pessoa = "436 - Nome", com fallback "sem nome na Gestão"
- [ ] Cor só com limite declarado, sempre com palavra e ícone
- [ ] Estados carregando/vazio/erro (com "Tentar de novo"), em português, sem jargão (D1, endpoint, v2)
- [ ] Título = nome no menu; sem login nem header próprio dentro da casca
- [ ] 390 px: sem rolagem lateral (`scrollWidth <= innerWidth`, teste automatizado); tabela vira cartão ou rola dentro da caixa
- [ ] Toque ≥ 44 px, corpo ≥ 14 px, campos 16 px, `:focus-visible`, contraste ≥ 4,5:1 (alvo 7:1)
- [ ] Filtros no hash; atualização de 2 min sem reload e sem perder texto
- [ ] Ação que sai da Central mostra destinatário e prévia; nada de `alert`/`prompt`
- [ ] Print 390 e 1366 conferido; 1 dado real conferido contra a fonte; `testes/rodar_testes.mjs` verde
- [ ] Estado atualizado na tabela de `docs/CENTRAL_JOTA_REFORMULACAO.md`
