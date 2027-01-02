# CFTV Matrix — Visão, Estado Atual e Próximos Passos

> Documento de continuidade. Criado em 23/09/2026 para que nenhuma sessão futura precise reconstruir o contexto.
> Atualizar sempre que uma decisão mudar. Documentos irmãos: `REGRAS_DE_NEGOCIO_CEVEN.md`, `MAPA_DEFINITIVO_ENDPOINTS_CEVEN.md`, `docs/DICIONARIO_CICLOS_WHATSAPP.md`, `OPERACAO_WHATSAPP/REGRAS_E_MEMORIA_OPERACIONAL.md`, `AUDITORIA_COMPLETA_PROJETO_23-09-2026.md`.

## 🌐 PREMISSA INEGOCIÁVEL — TUDO RODA ONLINE (Vitório, 23/09/2026)

**O projeto CEVEN várias telas roda ONLINE. Nada — nenhum dado, arquivo, cálculo, publicação ou execução — pode depender do computador do Vitório (nem de qualquer computador pessoal).**

- Dados vêm de fontes online (API do CEVEN, Google Drive, Cloudflare D1, GitHub) — nunca de arquivo local.
- Quem executa é a nuvem (Cloudflare Pages/Functions/D1, GitHub Actions) — nunca "rodar no PC".
- Se uma tarefa hoje exige o PC (rodar script, copiar planilha, publicar à mão), isso é uma **dívida a eliminar**, nunca um padrão a repetir. Não criar novas dependências do PC; se for inevitável, avisar o Vitório e registrar em `PREMISSA_ONLINE.md`.
- Ver `PREMISSA_ONLINE.md` (lista das dependências do PC que ainda existem e o plano para eliminá-las).

---

## 1. Visão (dita pelo Vitório em 23/09/2026)

O CFTV Matrix é a **central de monitoramento comercial ao vivo** das 11 filiais, pensada para ficar em TV/tela e alertar sozinha.

1. **Um link por filial / gerente** (modo TV travado na filial) **e um link central (matriz)** com todas as filiais.
2. Cada link **conecta na sessão do CEVEN e vai trocando (ronda) entre os vendedores** da filial, mostrando como a venda está.
3. **De tempo em tempo aparecem alertas** na tela.
4. **Os gatilhos são calculados dentro do próprio sistema** (não dependem de alguém olhar). Exemplos dados:
   - "Acabou de entrar uma devolução" → **notificar o vendedor**.
   - Evolução por hora: "às 08h: 0 pedidos, R$ 0 / às 09h: R$ 5.000 e 20 positivações / às 10h: R$ …, 4.000 positivações" — ou seja, **comparação entre snapshots horários** (delta).
5. Antes de evoluir: **documentar tudo** para não perder histórico de novo (este arquivo).

---

## 2. Arquitetura do CFTV hoje (o que existe no código)

### 2.1 Front-end — `public/index.html` (3771 linhas, arquivo único, Tailwind + Lucide)
- **Modo TV por URL:** `?filial=TBL` (11 siglas válidas: TBL, TPH, TCV, ABC, TCA, MCD, TCG, API, TBE, TPA, TSJ). Ativa `tv-mode-active`, esconde o login, mostra header "REC • CFTV AO VIVO", trava `lockedFilial` e **inicia a ronda automática** (`startPatrol`). *Este é o "link por filial" — já existe.*
- **Modo PC Master:** sem `?filial=`, abre um modal de login onde se escolhe filial (ou TODAS) e preset. *Este é o embrião do "link central".*
- `?theme=light|dark` força tema.
- **Matriz de câmeras** `#cftv-matrix`: cards por vendedor (`.cftv-card`), presets de grade `2x2`, `1+5` (1 master + 5), `3x3`, salvo em `localStorage.ceven_grid_preset`.
- **Ronda (patrol):** troca os vendedores exibidos a cada N segundos (`ceven_patrol_duration`, padrão 60s).
- **Radar por filial:** quais vendedores entram na ronda é escolhido em "Gerenciar Vendedores no Radar CFTV" e salvo em `localStorage` (`ceven_radar_reps_<FILIAL>`) — ou seja, **por navegador, não compartilhado**.
- **Atualização:** dados a cada 2 min (`init()` + `loadFlashAlerts()`); auto-reload da TV quando `/api/version` muda (checa a cada 30s).
- **Flash Alert modal:** lê `/api/flash-alerts?filial=` e mostra o 1º alerta (título, mensagem, impacto, drill-down de pedidos).
- Extras já presentes: sidebar de vendedores, envio de teste de WhatsApp (`/api/whatsapp/send-test`), resumo do dia (`/api/whatsapp/resumo-dia`), IA de WhatsApp (`/api/ia-whatsapp`), inteligência gerencial, radar horário (`/api/cron-radar-horario`).

### 2.1b Deploy publicado (link master provável) — `https://ceven-cftv-matrix.pages.dev/`
- Indicado pelo Vitório em 23/09/2026 ("achei o link master eu acho"). Confirmado por consulta: abre a **"CENTRAL MULTI-FILIAIS • 519 RCAs MONITORADOS"**, seletor "TODAS AS 11 FILIAIS (ROTATIVO)" + botões por filial, "Ronda Dinâmica: 43 RCAs em patrulha", presets 2x2 / 1+5 / 3x3.
- Links por filial seguem o padrão `https://ceven-cftv-matrix.pages.dev/?filial=TBL` (a testar uma a uma).
- `/api/version` respondeu `v2.17.0-blocked-orders-6x-daily-schedule`, status ONLINE.
- **Como o deploy funciona (corrigido em 23/09/2026):** o projeto Pages **não tem integração com Git**; cada publicação é manual via `wrangler pages deploy` (produção = `--branch main`; o histórico mostra deploys "Production / main" e um "Preview / clean-v3"). O que estava no ar antes (`v2.17.0-...`) veio de um deploy manual feito a partir da árvore local. Push no GitHub não publica nada. Comando em `CLAUDE.md`.
- **`/mobile.html` existe** em `public/mobile.html` (idêntico em `main` e `clean-v3`; correção: uma leitura anterior minha da pasta estava truncada e sugeriu que não existia). Hoje é uma **visão por vendedor (RCA)**, com seletor de vendedores da filial (ex.: RCA 193 · TBL), KPIs do dia/mês, roteiro e um "Copiloto IA" — **não** é uma visão por filial. Nasceu como "CEVEN Mobile Simulator" (commit e07f6ad).
- **Objetivo do celular (Vitório, 23/09/2026):** poder ver **qualquer filial** pelo celular → app novo/mobile-first (a `mobile.html` atual é ponto de partida, não o alvo).
- **Decisão de conteúdo (Vitório, 23/09/2026):** a ronda deve mostrar **as informações mais importantes** de cada vendedor/filial, **não** a tela do CEVEN. O isolador de sessões (§2.4) e iframes ficam **descartados/adiados** para a TV. A TV atual foi considerada visualmente ruim → **redesenho** é prioridade.
- **Ordem combinada:** 1º TV (redesenho) + celular; 2º gatilhos por horário; 3º WhatsApp ao vendedor. Enquanto isso, quem assiste à TV avisa o vendedor.

### 2.2 Dois backends para a mesma tela (atenção — divergem)
| | Local (`server.js`, Express :3000) | Nuvem (`functions/api/*`, Cloudflare Pages + D1) |
|---|---|---|
| Sobe com | `INICIAR_CFTV.bat` (`node server.js`) | `wrangler.toml` (`ceven-cftv-matrix`, `public/` como saída) |
| Dados | Chama o CEVEN ao vivo (6 endpoints por vendedor) | Chama o CEVEN ao vivo **e** lê o D1 (`rca_kpis`, `devolucoes_auditoria`, `pedidos_cortes`, ...) |
| `/api/flash-alerts` | **MOCK fixo** (1 alerta de "corte coletivo SNICKERS MARACUJÁ") | Consulta real ao D1 (cortes, zerados, devoluções) — `functions/api/flash-alerts.js` |
| Banco | `ceven_noc.db` (SQLite, `database.js` + `schema.sql`) | `ceven_noc_d1` (D1, mesmo schema + `migrations/`) |

### 2.3 Endpoints usados por vendedor (fonte de verdade: CEVEN)
`/api/rca/dashboard`, `/api/rca/produtividade`, `/api/rca/devolucoes`, `/api/rca/roteiro-hoje`, `/api/rca/roteiro-mes`, `/api/ceven/prospeccao-roteiro`; para histórico de pedidos/cortes: `/api/rca/historico-cliente/{id}`. Detalhes em `MAPA_DEFINITIVO_ENDPOINTS_CEVEN.md`. **A API só expõe por RCA individual — não existe endpoint consolidado de filial** (por isso o intraday varre 519 RCAs).

### 2.4 Isolador de sessões — `pipeline/proxy_ceven_isolator.js`
- Abre **40 servidores HTTP locais (portas 6101–6140)** que são proxies do CEVEN. Cada porta é uma **origem diferente** para o navegador → `localStorage`/cookies isolados → **várias sessões logadas do CEVEN ao mesmo tempo** (uma por vendedor/gerente) sem uma derrubar a outra.
- Remove `X-Frame-Options` e `Content-Security-Policy` (permite `<iframe>`), libera CORS.
- `/reset?to=/setup` limpa a sessão daquela porta.
- **É a base técnica do "link que vai trocando o CEVEN dos vendedores".**
- Está **acoplado ao `server.js`** por uma alteração **ainda não commitada** (comentário no código: "22 iframes persistentes"). O `index.html` atual **não tem nenhum `<iframe>`** — os cards são renderizados a partir de JSON da API. Ou seja: o mecanismo de iframes/isolador foi iniciado (provavelmente na sessão que se perdeu) mas **não está ligado à tela do CFTV**. **A confirmar com o Vitório.**

### 2.5 Fluxo de alertas que já existe (fora da tela)
- **WhatsApp por ciclos fixos** — `pipeline/ceven_unified_engine.js` (1618 linhas), disparado por `.github/workflows/ceven-cron-whatsapp.yml` (cron único `*/10 6-23 UTC seg-sex`, idempotente) e por `worker-cron/` (Cloudflare Worker só como gatilho externo). Ciclos: 04:00 aquecimento, 07:45 abertura, 11:30 gestão de campo, 14:30/17:00/18:30 vendas+zerados/fechamento. Envio via Evolution API, 14 gerentes, 30s entre envios. Ver `DICIONARIO_CICLOS_WHATSAPP.md`.
- **Snapshot horário** — `pipeline/3_sync_horario_intraday.js` varre 519 RCAs de hora em hora (09–18h), atualiza `rca_kpis`, detecta "pedidos desbloqueados, novas vendas, zerados" e consolida em `consolidado_executivo_live` (`pipeline/4_...`).
- **Radar horário** — `functions/api/cron-radar-horario.js` compara deltas e grava `flash_alerts` no D1 para as TVs.
- **Alerta WhatsApp de corte/devolução** — `functions/api/whatsapp/flash-alert.js` (POST, tipo `corte` | `devolucao`).
- **Gerentes** — tabela `gerentes_filiais` (`migrations/0003_gerentes_filiais.sql`; só TBL semeada) + `functions/api/whatsapp/gerentes.js`; contatos reais dos 14 gerentes em `scripts/gerentes_contatos.json` (usado pelo engine).

### 2.6 Modelo de dados (resumo — schema completo em `schema.sql`)
`filiais`, `representantes` (519 RCAs), `rca_kpis` (snapshot diário 30+ métricas), `consolidado_diario_filial`, `consolidado_executivo_live` (snapshot horário por filial + linha `GRUPO`), `clientes_historico_compras`, `pedidos_faturados_itens`, `pedidos_cortes_auditoria`, `devolucoes_auditoria`, `roteiros_visitas`, `flash_alerts`, `config_tv` (grid, rotação, intervalo/duração de alerta, tipos de alerta ativos: `corte_massa, zero_vendas, devolucoes, pex_perdido, meta_batida`), `gerentes_filiais`, entre outras.

---

## 3. Regras que valem para tudo (resumo — fonte: `REGRAS_DE_NEGOCIO_CEVEN.md`)
- **11 filiais** oficiais e **519 RCAs**; hierarquia Vendedor → Supervisor → Filial → Locomotiva é sempre **soma bottom-up** (sem rateio proporcional).
- **Canais (Cód. Área):** cobrança de rota/eficácia só em **V (VJ)** e **P (PET VJ)**; **G e S** (gerente/supervisor) ficam fora das médias; elegível = meta>0 e carteira/rota>0.
- **MCD e TPH** têm 2 gerentes cada (sub-gerências fixas na seção 9 das regras) — relevante para **"um link por gerente"**: nessas duas filiais o link por gerente **≠** link por filial.
- SKU **12229** (Batata Atlantic Especial KG) é sempre ignorado.
- **Proibido:** inventar pedidos, horários, rotas ou rateios; criar pedidos sintéticos.

---

## 4. Lacunas e riscos encontrados (não corrigidos — só registrados)

1. **`server.js` viola a regra "proibido inventar dado"** (`fetchVendorFull`): gera `pedidos_digitados_hoje` **sintéticos** (pesos fixos 35/25/18…, número `id000540+`, data fixa `'31/08/2026'`, mix de produtos fictício de um catálogo hardcoded), `prospects_rota` com texto e potencial fixos, `dias_sem_compra: 45` fixo para qualquer inativo, e **valores-padrão falsos** quando a API falha (meta 125.000, fat 105.000, pct 84…). O mesmo `/api/flash-alerts` local é um mock. A versão Cloudflare (`functions/api/`) precisa ser auditada para o mesmo problema antes de servir de base.
2. **Não existe motor de gatilhos no CFTV.** Os alertas de hoje ou são mock (local) ou vêm de dois mecanismos separados (radar horário → D1; ciclos do WhatsApp). Falta um **único** lugar que compare snapshots e emita eventos.
3. **Não existe "link por gerente"** — só por filial. E nada de "link central" dedicado (hoje é o modo PC Master com modal de login).
4. **Não há notificação ao vendedor.** O WhatsApp só chega ao Vitório e aos 14 gerentes; não há cadastro de telefone de RCA (`representantes` não tem telefone) nem regra de opt-in. Definir isso antes do gatilho "devolução → avisar o vendedor".
5. **Seleção de vendedores da ronda fica em `localStorage`** — cada TV precisa ser configurada à mão e não reflete o cadastro real.
6. **Dois backends divergentes** (local mock/real vs. Cloudflare D1). É preciso decidir qual é o oficial para a TV.
7. **Segurança** (detalhe em `AUDITORIA_COMPLETA_PROJETO_23-09-2026.md` §3): senha `abc123`, API key da Evolution e token JWT hardcoded; `/api/admin/supervisores` do CEVEN expõe hashes. Pendentes de decisão. O isolador expõe proxy do CEVEN em `0.0.0.0` (rede local) sem autenticação — restringir a `127.0.0.1` se a TV não for outra máquina.
8. **Alteração não commitada** em `server.js` (isolador + rota `/analises`) e vários arquivos soltos na raiz/`analises/` — ver `git status`.
9. **Sem README** na raiz (apontado na auditoria).

---

## 5. Proposta de próximos passos (para decidir juntos — nada disso foi iniciado)

1. **Validar o entendimento** deste documento com o Vitório (seção 6 tem as perguntas).
2. **Definir a fonte única** da TV (local ou Cloudflare) e **remover os dados sintéticos** do caminho da TV.
3. **Links:** `?filial=XXX` (já existe) + `?gerente=<id>` (com MCD/TPH por sub-gerência) + link central (`/` ou `?matriz=1`) com ronda entre filiais. Guardar a lista de vendedores da ronda no banco/JSON, não em `localStorage`.
4. **Motor de gatilhos:** uma função que recebe `snapshot_anterior` e `snapshot_atual` (por RCA e por filial, vindos de `rca_kpis` / `consolidado_executivo_live`) e devolve eventos tipados. Candidatos já citados:
   - **Devolução nova** (nota nova em `/api/rca/devolucoes` que não estava no snapshot anterior) → alerta na TV + aviso ao vendedor.
   - **Evolução horária** (pedidos/R$/positivações por hora, com delta vs. hora anterior e vs. mesmo horário de ontem).
   - Já previstos no `config_tv`: `corte_massa`, `zero_vendas`, `pex_perdido`, `meta_batida`.
   - Regra de idempotência igual à do WhatsApp (não repetir o mesmo evento).
5. **Exibição:** fila de eventos com prioridade, respeitando `intervalo_alerta_min` e `duracao_alerta_min` do `config_tv`.
6. **Ligar (ou descartar) o isolador de sessões** conforme a decisão sobre iframes (pergunta 3 abaixo).

---

## 5b. Plano de implementação (ordem combinada em 23/09/2026)

**Regra de acesso (Vitório):** cada filial/gerente recebe **um link específico**, que fica fixo na TV daquela filial. Ninguém troca de filial nessa tela; só ajusta botões internos da própria filial. O link central (matriz) é o único que enxerga várias filiais. Hoje o `index.html` permite trocar de filial pelo seletor `master-filial` mesmo em `?filial=`, o que precisa ser removido no modo TV.

1. **Redesenho da TV** (dados reais, ronda com as informações principais) — proposta em `docs/proposta_tv/proposta_tv_tbl.html`.
2. **Links travados por filial/gerente** (`?filial=`, depois `?gerente=`, respeitando MCD e TPH) + link central.
3. **App de celular** para ver qualquer filial (a `public/mobile.html` atual é visão por vendedor e serve só de ponto de partida; o app novo é mobile-first e por filial). Precisa ser definido como o celular respeita a regra de link travado.
4. **Gatilhos por horário** (motor único de eventos por delta de snapshot; devolução nova, evolução horária, zerados, etc.).
5. **Notificação ao vendedor por WhatsApp** (depende de cadastro de telefones; fora do escopo até lá — quem assiste à TV avisa).
6. **Limpeza do `server.js` local** (remover dados sintéticos e mock de flash alert) e definição do backend oficial da TV.

---

## 5c. Alertas de gravidade definidos pelo Vitório (23/09/2026)

Todos são **por estado** (calculáveis só com a leitura atual da API — não exigem histórico), por isso podem entrar na v1.

| Nível | Regra | Dado (endpoint `/api/rca/roteiro-hoje` etc.) |
|---|---|---|
| 🔴 **Pênalti gravíssimo** | Justificativa de visita sem venda **"ESTOQUE SUFICIENTE"** em cliente com **mais de 30 dias sem compra** | `motivo_nao_visita` + `hoje − data_ultima_compra` |
| 🔴 **Pênalti gravíssimo** | Justificativa **cliente fechado** em cliente com **mais de 30 dias sem compra** *(a confirmar qual motivo: "ESTABELECIMENTO TEMPORARIAMENTE FECHADO" e/ou "ENCERROU AS ATIVIDADES")* | idem |
| 🔴 **Mais que vermelho** | **10:00 (horário de Brasília)** e vendedor VJ com rota **sem nenhuma venda** | `digitacao_hoje`, `positivacao_hoje`, `roteiro_hoje` |
| 🔴🔴 **Ainda mais vermelho** | **10:00 (Brasília)** e vendedor VJ com rota **sem nenhuma visita feita** (todos os clientes ainda `AGENDADO`/`ABERTO`) | `roteiro_hoje[].status` |

Observações técnicas: o relógio da regra das 10h deve usar `America/Sao_Paulo` (não o horário do aparelho). `dias_sem_compra` não vem pronto: é calculado. O `roteiro-hoje` não traz o horário da visita, só o status e a duração (`tempo_visita`) — "sem visita às 10h" = nenhum cliente com status diferente de agendado/aberto.

**Layout combinado (a validar):** ~10 min de ronda dos vendedores (agrupados por supervisor, na v2), ~10 min de painel de alertas, alternando a partir das 08:00. Ideias para o painel: precisam de ajuda agora, placar por supervisor, pulso por hora (exige histórico de snapshots), devoluções/cortes do dia, comemorações (meta batida / primeira venda).

**Supervisor/gerente:** aparecem no app do CEVEN, mas não nos endpoints `dashboard`/`produtividade`/`roteiro`/`representante`. Fontes: `/api/gerente/supervisores` e `/api/gerente/supervisor/rcas` (exigem login de gerente) ou `scripts/supervisores_11_filiais_completo.json` (não versionado; teria de virar JSON estático versionado, atualizado diariamente).

---

## 5d. Estado em 23/09/2026 (noite) — o que já está no ar

- **TV da filial** `/tbl` (e as 10 outras siglas) → `/tv?filial=XXX`: ronda (vendedor a vendedor, com rota do dia), painel (alertas, justificativas, ranking, devoluções), visão de supervisores, alternância 08–19h em blocos de 10 min, diário de bordo exportável, botão Revisar 30 min, Tela cheia (F), atualização automática por versão.
- **Alertas em tela cheia (VAR):** pênalti (ESTOQUE SUFICIENTE / cliente fechado com mais de 30 dias sem compra), cartão vermelho (10h sem venda), expulsão (10h sem visita), supervisores (11:30). O lance fica 60 s na tela (ou até clicar).
- **Supervisores 11:30–12:00:** `functions/api/tv-supervisores.js` (login admin guardado como **segredo do Cloudflare**: `CEVEN_ADMIN_USER`/`CEVEN_ADMIN_PASS`). Às 11:30 aparece o VAR com a lista e, até as 12:00, a visão "Supervisores" fica em destaque (só se houver pendentes). Pendente = não lançou compromisso (matinal) e/ou não iniciou RET. **Risco aceito:** o site é público, então o nome do supervisor + 2 booleanos ficam acessíveis a quem tiver o link; proteção real = Cloudflare Access (pendente).
- **Publicação:** sempre `node publicar_tv.js "mensagem"` (troca a versão sozinho → as TVs abertas recarregam em até 30 s, sem interromper um lance). Tela cheia do **navegador (F11/kiosk)** sobrevive à atualização; a do botão volta com um clique.
- **Achados de dados (TBL, 23/09):** 25% das visitas com 0 min; 36 "PEDIDO A DIGITAR" sem venda; GPS de check-out inutilizável hoje (150 de 336 com coordenada > 50 km); 22 pênaltis; 239 justificativas (47 "estoque suficiente").

## 5e. Próximas ideias já pedidas (backlog)

1. **TV da Matriz (link central):** em vez de vendedor a vendedor, **filial e supervisor no consolidado**, mantendo pênaltis. Proposta do Vitório: 11 filiais × ~4 min = ~44 min por volta; o restante do tempo para pênaltis e insights.
2. **Cadência:** cada vendedor faz 2–3 visitas/hora (≤ 20 PDVs/dia) → o estado de um vendedor muda a cada ~20 min. Blocos fixos de 10/10 min talvez não sejam necessários; avaliar ronda contínua + painel curto periódico + janelas por horário (ex.: supervisores 11:30–12:00) + interrupções por lance.
3. Alertas novos: visita de 0 min em série, "pedido a digitar" sem venda após 17h, comemorações (primeira venda, zerado que vendeu, meta batida), devolução nova, corte do dia, pedidos bloqueados, zerados por supervisor, ranking de filiais, recuperação de inativos / Volta Comigo (TPH).
4. **Supervisor na ronda dos vendedores:** agrupar por supervisor (fonte: `/api/gerente/supervisor/rcas` ou árvore viva versionada).
5. **App de celular** (qualquer filial) — a `public/mobile.html` é só ponto de partida.
6. Investigar o formato das coordenadas de GPS (check-out) antes de usar como alerta.

---

## 5f. Decisões do Vitório (24/09/2026, madrugada)

- **TV e WhatsApp têm a mesma base de vendedores** ("projetos primos"): a fonte é a coluna `MOSTRA NOS DISPAROS` da aba `MOSTRA_DISPAROS` de `VENDEDORES AUDITADOS.xlsx` (Drive). **Não** criar coluna separada "MOSTRA NA TV".
- **TV da Matriz (link central):** mostra **filiais e supervisores** conforme combinado (~4 min por filial). **Nos momentos de pênalti, pega os casos mais críticos de todas as filiais.** Ideia do Vitório: **ranking com notas (criticidade)** para priorizar. **Objetivo declarado: tratar problemas** — a matriz é uma ferramenta de triagem (o que atacar primeiro), não só de exibição.
- Pendente de desenho: fórmula da "nota de criticidade" (peso de cada tipo de lance, reincidência, valor em risco, tempo sem resolução) e ciclo de atualização da matriz (519 vendedores).

## 5g. Subdivisões de filial (engenharia, 24/09/2026)

A planilha pode dividir uma filial por gerente (`TPH_VAGNER`, `TPH_FABIO`, `MCD_CLEVERSON`, `MCD_ADRIANO`). Um bug inicial fez TPH e MCD ficarem vazias na matriz e caírem no fallback na TV de filial. Solução estrutural: normalização única na leitura da planilha (`SIGLA_GRUPO` -> filial canônica + `grupo`), consumidores tolerantes a JSON antigo, filtro `?grupo=` na TV e subtotal por grupo na matriz. Qualquer divisão futura (ex.: `TCA_NORTE`) funciona só editando a planilha.

## 6. Perguntas em aberto para o Vitório

1. A tela do CFTV deve continuar **desenhando os cards com dados da API** (como hoje) ou **embutir o próprio app do CEVEN em iframes** (uma sessão por vendedor, via isolador 6101–6140)? "Passando / trocando o CEVEN dos vendedores" quer dizer exatamente qual das duas?
2. Como cada vendedor entra no CEVEN nas sessões isoladas — login/senha por vendedor ou há um acesso de gerente que enxerga todos?
3. "Notificar o vendedor": por **WhatsApp** direto ao RCA? De onde vem o telefone dele?
4. **Link por gerente** = só filtro de filial, ou precisa respeitar as sub-gerências de MCD e TPH (e talvez supervisor)?
5. Onde a TV roda: **PC local** (`INICIAR_CFTV.bat`) ou **Cloudflare Pages**?
6. Quais gatilhos entram primeiro (ordem de prioridade)?

---

## 7. Como rodar hoje
- Local: `INICIAR_CFTV.bat` (mata `node.exe`, abre `http://localhost:3000`, roda `node server.js`, que também sobe o isolador nas portas 6101–6140). TV de uma filial: `http://localhost:3000/?filial=TBL`.
- Nuvem: `wrangler pages deploy` (saída `public/`, D1 `ceven_noc_d1`).
- Disparos automáticos: GitHub Actions (`.github/workflows/ceven-cron-*.yml`); branch de trabalho `clean-v3`.

---

## 8. Estado em 27/09/2026 — lances completos, VAR com vídeo, Hat-Trick real

**Escopo ativo bloqueado (CLAUDE.md):** todo trabalho está confinado a `public/matrizapp.html` e
`public/tvapp.html` (e suas mecânicas de futebol/VAR). `public/tv_executiva.html` é **outro
projeto** — nunca mexer nele aqui.

### 8.1 Todos os 26 lances do livro de regras implementados
Ver `REGRAS_CFTV/LIVRO_DE_REGRAS_CFTV.md` para a tabela completa (G01–G12, V01–V03, A01, P01–P02,
I01–I02, D01). Cálculo idêntico em `tvapp.html` e `matrizapp.html` (funções compartilhadas
`textoGol`, `diasUteisMes`, `distanciaM` — conferido byte a byte).

**Hat-Trick (G06) virou lance real de produção** (antes só existia como demo no botão de teste):
detectado por 3+ aumentos de `dig_hoje` em até 120min, dispara a animação dedicada do Gemini
(`iniciaAnimHatTrick`) com os valores reais dos incrementos — nunca nome de cliente inventado.
**Definição travada pelo Vitório:** só existe o Hat-Trick diário; não há conceito de "3 dias/
semana" como lance separado.

"Semana Invicta" segue só como demo (`/testar`) — critério de disparo real ainda não definido.

### 8.2 Dinâmica VAR completa
LANCE (vídeo real ou animação vetorial) → VAR REVISANDO (pausa dramática ~2.5s) → REPLAY (mesmo
vídeo, mais curto) → DECISÃO (texto com vendedor/motivo/valor, 45s na tela). Objetivo: dar tempo
de ver o que aconteceu e agir (comemorar ou cobrar).

### 8.3 Bug de tela preta — resolvido
Causa raiz: `ov.innerHTML = ''` (chamado a cada novo lance) destruía o `<video>` mesmo mantendo a
referência JS. Fix: vídeo isolado em `<iframe>` (`public/animacoes/player_video.html`) dentro de
`#video-lance-fixo`, um `<div>` **irmão** de `#ov` — nunca tocado pelo reset de HTML.

### 8.4 Regressão corrigida: `tv-mostra.js` tinha voltado a depender do PC
Em algum momento entre sessões, `functions/api/tv-mostra.js` perdeu a leitura direta do Google
Drive e passou a depender de uma tabela D1 (`config_equipe_soberana`) sem nenhum script
alimentando-a — na prática caía sempre no fallback do JSON estático gerado só pelo PC
(`publicar_tv.js`). **Corrigido em 27/09/2026**: restaurada a leitura direta do Drive como fonte
primária (confirmado ao vivo: `/api/tv-mostra` responde `"origem":"drive"`), cópia estática só
como fallback de rede. Vendedor novo na planilha aparece na TV em até 3 min, sem ninguém rodar
nada no PC.

### 8.5 Ferramentas de teste (novas)
- `/testar` — todos os botões de animação, sem precisar abrir filial real.
- `/debugvideo` — toca os vídeos reais com log de eventos do `<video>` na tela (para diagnosticar
  em Smart TV real, sem console do navegador).

### 8.6 Pendências
1. Gerar os 15 vídeos restantes (Vermelho, Amarelo, Impedimento, Pênalti, Defesa) — prompts a
   recriar em `REGRAS_CFTV/PROMPTS_VIDEOS_ANIMACOES_TV.md`.
2. Definir critério real da "Semana Invicta" da filial (discussão iniciada 27/09, não fechada).
3. Documento de gestão de equipe (`/gestao-equipe`, `/apresentacao-diretoria`, `/brasileirao`)
   apareceu em domínio fora deste repositório local durante a sessão de 27/09 — origem ainda não
   esclarecida; não é código deste diretório.
4. Commit feito na branch `cftv-triunfante` em 27/09 (13 arquivos, sem tocar `tv_executiva.html`)
   — sem push ainda.

### 8.7 Faturado/Meta do mês da TV Executiva — corrigido, cuidado com carga no CEVEN (29/09/2026)
**Causa raiz do "faturamento errado":** `public/executiva_resumo_mes.json` era um arquivo
estático (nem versionado no git), gerado manualmente uma vez em 27/09 22:54h e nunca mais
atualizado — violava a premissa online. A TV Executiva mostrava R$47,6M parado enquanto a matriz
(dado ao vivo) já mostrava R$50,5M.

**Fix:** faturado/meta/positivados do mês agora vêm de `/api/rca/dashboard` (único endpoint do
CEVEN com `financeiro.faturado/meta` e `positivacao.realizado/meta` — não existe endpoint
agregado por filial, só por RCA), gravados em `resumo_executivo_live` (migration 0005) e lidos
por `tv_executiva.html` via `/api/mapa-executivo-live`.

**Incidente evitado por pouco:** a 1ª versão somou essa chamada de `dashboard` DENTRO do cron de
5min (`cron-mapa-executivo.js`, que já varre roteiro-hoje + produtividade para ~560 RCAs em
lotes de 40) — 560 chamadas extras por ciclo, 33% a mais de carga. O CEVEN caiu por completo
minutos depois (confirmado por `curl` direto na raiz do domínio: timeout total). Não dá pra
provar causalidade com certeza, mas o timing foi imediato o suficiente pra não arriscar de novo.

**Decisão do Vitório:** "cuidado para não sermos nós a derrubar ele com muitas requisições... tem
que sempre ir buscando aos poucos e em lote." — vale como regra permanente pra qualquer cron
novo neste projeto, não só este caso.

**Solução final:** cron **separado** (`cron-faturado-mes.js` + `tv-faturado-mes-cron.yml`), a
cada 15min (offset dos minutos do cron de 5min, nunca corre junto), lotes de 10 RCAs (não 40) com
pausa de 400ms entre lotes. Grava via `INSERT ... ON CONFLICT DO UPDATE` só nas colunas do mês,
sem mexer nas colunas de visita/pedido que o outro cron já grava.

**Regra geral daqui pra frente:** nenhuma chamada nova ao CEVEN entra no cron de 5min existente.
Qualquer indicador novo que exija 1 chamada por RCA ganha cron próprio, mais espaçado, lotes
pequenos.

## Gol Qualificado — bronze a platina (Vitório, 05/10/2026)
- Resgate de Inativo, Dobrou o Mix e Dobradinha das Quinzenas ganham nível pelas **indústrias diferentes no pedido do cliente no dia**: 1 bronze (+0), 2 prata (+1), 3 ouro (+2), 4 diamante (+3), 5 ou mais platina (+4). Sem valor mínimo (1 produto já conta; linha de R$ 0 não conta). Gols do dia inteiro não qualificam.
- Carteira **só Mondelez** (campo `carteira: MONDELEZ` do vendedor na Gestão de Equipe; hoje os 35 de TBE): conta **categorias** da Mondelez, mesma escada. TCG e TSJ: falta o Vitório dizer quais vendedores.
- Fonte: `public/catalogo_industrias.json`, gerado de `config/catalogo_produtos_por_filial.csv` por `node gerar_catalogo_industrias.js`. O nível vai no carimbo `[QUALIF:NIVEL:+N]` da prova do lance; `/api/brasileirao-lances` soma o extra. Vale só para lances gravados de 05/10/2026 em diante. Regulamento (aba da liga) atualizado.
- **Carteira (Vitório, 05/10/2026):** TCG inteira = `MONDELEZ` (31 vendedores); TBE = `MONDELEZ` (35). TSJ = `AUTO` (45): o vendedor que tiver **mais de 90% do valor dos pedidos de hoje em Mondelez** conta categorias; os demais contam indústrias. A conta usa os pedidos do dia de todos os clientes positivados do vendedor (`carteiraEfetiva` em `functions/_lib/qualificacao_gol.js` e `carteiraEfetivaUI` nas telas).
- **Pedido de outro vendedor no mesmo cliente (05/10/2026):** `historico-cliente` traz pedidos de TODOS os vendedores do cliente. O número do pedido é `RCA + 6 dígitos` (177000874 = RCA 177). `tv-vendedor` só analisa o pedido do próprio RCA (caso TPH 60: corte de Twix da pasta Mars de outro RCA apareceu no boletim do 60). Corrigido tambem no motor do WhatsApp (cortes, bloqueados e recuperados so do pedido do proprio RCA), por ordem do Vitorio.

## Supervisores: botão na Matriz + painel gerencial da semana (Vitório, 06/10/2026)
- Matriz: botão **👔 Supervisores** (barra de baixo). Mostra, filial por filial (gira entre as 11), o MESMO formato da TV da filial: card por supervisor com Compromisso (matinal) e RET, PDVs, nota média e **fotos**; embaixo, o painel gerencial da semana.
- Painel gerencial (Matriz e filial): supervisor x segunda a sexta. **FEZ** = compromisso matinal E rota (RET); **PARCIAL** = só um dos dois; **NÃO FEZ** = nenhum; hoje sem nada = PENDENTE (o dia não acabou); futuro "—"; feriado nacional "feriado". Coluna Semana = dias FEZ / dias fechados.
- Fonte: `/api/tv-supervisores-semana` (CEVEN matriz-compromissos e matriz-ret, `porDia`), `/api/tv-supervisores` (dia, com fotos). Nomes de `NAO_SUPERVISORES` (04/10) ficam fora. Código visual único em `public/animacoes/tv-animacoes.js` (`supCardsHtml`, `supSemanaHtml`).
- **REGRA REFORÇADA (Vitório, 06/10/2026): PROIBIDO dado inventado/estimado em qualquer tela ou cálculo.** Removidos: quinzenas estimadas (48%/52%) no popup do gol; preço padrão de R$ 15 nos cortes do WhatsApp (agora preço real do item ou `vl_perdido_logistica` do CEVEN). Pendente de decisão: a "Projeção" e o "Ritmo" da TV Executiva (extrapolação com horário presumido 7h–19h).
- **Supervisores na Matriz (06/10/2026):** menu de filial (Girar / Todas / cada filial), botão de travar o giro, "só pendentes", e o painel gerencial da semana fixo (sticky) no topo, com os cards rolando por baixo; na TV da filial o painel também fica fixo no topo.
- **Madrugada (06/10/2026):** o coletor e a gravação de lances ignoram antes das 06h (à meia-noite o CEVEN serve o roteiro de ontem com o dia novo e os lances eram repetidos como de hoje).
- **Painéis escolhíveis (Vitório, 06/10/2026):** cada um dos 4 quadros do Painel (Matriz e TV da filial) tem um seletor: alertas, justificativas, digitado, pênaltis, 🟥 cartões vermelhos, 🟨 cartões amarelos, gols, defesas, impedimentos e gol contra (lista do dia, mais recente primeiro). A escolha fica gravada no navegador (`ceven_painel_slots_v1`). Na Matriz o Painel Nacional agora ocupa a tela toda.
- **Brasileirão (06/10/2026):** largura responsiva (a coluna "Por quê" não é mais cortada) e nova aba **🎯 Gabarito do Dia**: cada regra oficial com seus pontos e quantos lances reais do dia caíram nela, com o total de pontos.
- **Tela exclusiva `/supervisores` (Vitório, 06/10/2026):** compromisso matinal e RET de hoje (cards com fotos, todas as filiais em grade), KPIs, e o painel gerencial da semana fixo no topo (fez / parcial / não fez), com filtro por filial, busca por nome, "só pendentes", navegação de semana e tela cheia. Atalho no cabeçalho do Brasileirão.
- **Incidente nos endpoints de supervisores (08/10/2026):** chamadas a `/api/tv-supervisores` e `/api/tv-supervisores-semana` retornaram HTTP 502 com `{"erro":"login no CEVEN falhou"}`. A captura da Matriz mostrou cards diários já carregados e semana ainda carregando; a Matriz mantém os últimos cards válidos em memória. A captura dos secrets do Pages mostrou `CEVEN_ADMIN_USER` e `CEVEN_ADMIN_PASS` configurados. Teste direto ao upstream confirmou `POST https://ceven.drivetriunfante-locomotiva.com.br/api/admin/login` respondendo HTTP 500 `{"statusCode":500,"message":"Internal server error"}`; a página administrativa carrega, mas o endpoint de login falha no próprio servidor Express do CEVEN, inclusive com corpo vazio. O backend do CEVEN não está neste repositório, portanto essa falha precisa ser corrigida no serviço CEVEN. No CFTV, os endpoints passaram a compartilhar a tentativa de login concorrente, e `public/tvapp.html` deixou de repetir imediatamente a chamada semanal depois de um erro; o log da filial TCA tinha 106 respostas 502 repetidas. A tela `/supervisores` também passou a exibir o erro em vez de permanecer carregando. Correção do CFTV ainda não publicada: a CLI Wrangler está autenticada numa conta Cloudflare diferente da conta proprietária do Pages (erro 10000).
- Brasileirão: tabelas Gabarito e Lances do Dia quebram linha (não cortam mais Pontos / "Por quê" na lateral).
- **Popup de decisão compacto (Vitório, 06/10/2026, foto da TV):** os campos curtos (filial, vendedor, supervisor, check-in/out, tempo) ficam lado a lado em 3 colunas com rótulo pequeno em cima; texto longo (lance, pedido, qualificação, quinzenas) ocupa a linha inteira; o popup nunca passa de 94% da altura da tela (rola se precisar). O gol de cliente não repete o cliente (já está no LANCE) nem o valor (já está no PEDIDO DE HOJE). Vale para todos os lances.

## Regras novas dos cartões e pênalti (Vitório, 06/10/2026)
- 🟨 **Amarelo (-3) às 10h** (11h no fuso: TCG/MCD/TCA): rota ativa **sem nenhum pedido e/ou sem nenhuma visita** — inclui quem não fez nenhum check-in de varejo (a prova do lance diz qual dos dois casos). Chave `ven10`.
- 🟥 **Vermelho / Abandono (-10) às 11h** (12h no fuso), antes às 10h: rota ativa que chegou ao horário sem nenhuma visita feita (ou rota finalizada sem nenhuma venda). **Chave nova `vis11`** (a `vis10` ficou para os dias anteriores). Amarelo e vermelho somam se o vendedor continuar sem visita.
- 🚨 **Pênalti vale -4** a partir de 06/10/2026 (antes -6); os dias anteriores ficam em -6 (o passado não se refaz). Regra no endpoint `/api/brasileirao-lances` (por data).
- Hoje (06/10): os vermelhos de 10h gerados pela regra antiga foram tirados da liga (`lances_excluidos_liga`); os vendedores sem visita recebem o amarelo.
- Brasileirão: tabelas Lances do Dia e Gabarito sem rolagem lateral; colunas "Super Pedidos" (gols de Super Pedido, ≥ R$ 15 mil no dia) e "Inativos resgatados" (gols de Resgate de Inativo) explicadas; a página recarrega sozinha quando sai versão nova.
- **Horários dos lances (Vitório, 06/10/2026):** Gol Relâmpago só com check-in antes das 09h00 (10h00 no fuso TCG/MCD/TCA); **Gol nos Acréscimos só com check-in de 16h30 a 18h00 (17h30 a 19h00 no fuso)** — depois do limite não é aceito, ninguém trabalha fora do horário; Amarelo a partir das 10h (11h fuso); Vermelho de abandono a partir das 11h (12h fuso). Cada lance só nasce na sua janela.
- **Cartões amarelos:** um popup por vez com a lista (TV: da filial; Matriz: um por filial), não um popup por vendedor.
- **Painéis:** o menu de escolha fica no cabeçalho do quadro (fixo no topo, ao lado do título); só se troca o menu. Texto do regulamento e colunas: não existe "Gerente Regional" (é "Gerente").
- **TV/Matriz só mostram lance de hoje de verdade:** `/api/tv-lances` não devolve madrugada (antes das 06h) nem lance tirado da liga (`lances_excluidos_liga`); o log local do navegador foi renovado (`*_log2_`). Detalhe de pênalti mostra a hora e os dias sem compra.
- **Goleada (Vitório, 06/10/2026: "tem certeza que tem 12 clientes?"):** passa a exigir **10 ou mais CLIENTES positivados comprovados na rota** (status POSITIVADO/EFETIVADO). A contagem `positivacao` do CEVEN são PEDIDOS e não prova clientes (MCD 420: 12 pedidos de R$ 164 em média, 0 visitas, 0 clientes positivados na rota). As 262 goleadas de 28/09 a 05/10 foram gravadas com a regra antiga e **não puderam ser reconferidas** (o Data Lake local não cobre os dias): decisão pendente do Vitório.
- **Cartões de 10h e 11h na TV:** o coletor do servidor registra o cartão no minuto exato (10:00:02), antes da tela calcular; a tela tratava como "já conhecido" e não avisava. Agora a tela avisa UMA vez por dia (por navegador) a lista de amarelos (10h) e de vermelhos de abandono (11h) a partir dos lances do servidor.
- **Popup de decisão redesenhado por consultor de UI/UX (Vitório, 06/10/2026: "tá bem feio"):** os PONTOS da liga são o herói (ex.: "+9", "-5", ~160px em Full HD) ao lado do nome do lance; borda, faixa de topo e brilho mudam por tipo (verde gol, amarelo cartão amarelo, laranja impedimento, vermelho pênalti/vermelho); nível da qualificação vira pílula (bronze/prata/ouro/diamante/platina); vendedor em 2º nível; evidências em cartões (3 colunas); veredito em faixa no rodapé; tamanhos limitados pela altura da tela (cabe em 1920x1080 e 1280x720). Proposta e CSS originais em `scratch/ux_popup_proposta.md` e `scratch/ux_popup.css`.

## ÁRVORE VIVA DO CEVEN — o supervisor vem SEMPRE do CEVEN de hoje (Vitório, 06/10/2026)
- **Regra:** a árvore supervisor→vendedores do CEVEN é reorganizada todo dia; **ela manda no supervisor**. A Gestão de Equipe NÃO guarda/impõe supervisor: ela manda em `mostra`, `canal` e gerente/`grupo`. Em 06/10 a Gestão tinha o supervisor errado para 11 de 14 vendedores de TPA (equipes de Douglas e Anderson Giovani trocadas), o que bagunçava os lances e o WhatsApp.
- **Fonte:** `/api/gerente/tabelas-cascata` (login por gerente de filial), a mesma do WhatsApp. `functions/_lib/arvore_ceven.js` baixa as 11 filiais e grava no D1 (`arvore_supervisores`); `/api/tv-mostra` aplica por cima do supervisor da Gestão (o antigo fica em `supervisor_gestao`). O coletor (`cron-lances`) renova a cada 45 min; `/api/cron-arvore` força. Segredo: `CEVEN_GERENTE_SENHA` (Cloudflare Pages).
- **WhatsApp:** `aplicarMostraDisparos` não troca mais o supervisor do CEVEN pelo da Gestão.
- **Limitação:** os lances JÁ gravados de 28/09 a 05/10 guardam o supervisor daquele momento (vindo da Gestão); não há foto diária da árvore para refazer o passado.
- **A árvore viva traz também os VENDEDORES (06/10/2026):** quem está na árvore do CEVEN e a Gestão ainda não conhece entra sozinho nas listas (mostra = SIM, supervisor/canal do CEVEN, gerente/grupo dos colegas do mesmo supervisor; marcado `auto_arvore`). Não entram: vaga ("VAGO"), conta do próprio supervisor/gerente, canal GER/SUP. A Gestão de Equipe continua mandando só em mostra / não mostra (e canal, gerente/grupo): para esconder um vendedor que veio da árvore, "OCULTAR" na Gestão grava o registro já oculto. Vendedores que só a Gestão tem (fora da cascata do CEVEN, ex.: 10 de TCV com supervisor Rosival, ativos no CEVEN) NÃO são removidos: a cascata do CEVEN não é completa.
- **Nível do gol vale para TODOS os gols (Vitório, 06/10/2026), menos o Campeão da Rodada (é do mês):** gol de cliente (Resgate, Dobrou o Mix, Quinzenas) = indústrias do pedido do cliente; gol do dia (Super Pedido, Goleada, Relâmpago, Acréscimos, Meta do 1º Tempo, Máquina de Conversão, Hat-Trick) = indústrias de **todos os pedidos do vendedor no dia** (`industrias_dia` do `/api/tv-vendedor`). "Pedido Feito na Rota" (+1) NÃO é gol e não qualifica (pergunta pendente ao Vitório). O gol de hoje já gravado sem nível recebe o nível na próxima rodada do coletor.
- "Gerências Regionais" → **Gerências** (não existe "Regional").

## Decisões e correções de 06/10/2026 (tarde)
- **Plus de Liderança (Liga dos Supervisores):** Compromisso até 10h = +5, RET = +5; **Fair Play (zero devoluções) RETIRADO** (Vitório). Só desempate; sem punição.
- **Pedido Feito na Rota também é qualificado** (bronze a platina, extra pelas indústrias do pedido do cliente), como os gols. Vale para lances gravados daqui em diante.
- **/divergencias** virou tela de decisão: A) NÃO MOSTRA na Gestão (continua assim?), B) CEVEN que a Gestão nunca viu. Mostra meta, faturado+pendente (como no CEVEN), positivação, **canal da Gestão x canal do CEVEN (area_atuacao)** e filtro por filial. **Gerente pede (com motivo) e a Diretoria aprova na própria tela** (fila `solicitacoes_ajuste_equipe`); com a senha da Diretoria o clique grava direto (`/api/equipe-decidir`).
- **Rodapé da TV/Matriz:** os botões de teste de animação foram para o menu "🎬 Lances ▾". **Supervisores (Matriz):** tela dividida (painel da semana à esquerda, cards à direita).
- **Coesão de número (devoluções):** a varredura central atualizava devoluções só 1 em cada 10 ticks (~25 min de atraso vs. WhatsApp, que lê ao vivo). Agora devoluções de todos os vendedores a cada 3 ticks (~7 min), com prioridade e ponto de partida girando. Dashboard continua a cada 10.
- **Lances na tela (TV e Matriz):** o coletor (de 5 em 5 min) registra antes da tela; antes a tela marcava tudo como visto e ficava muda. Agora o lance registrado nos últimos 12 min e ainda não mostrado entra na fila do VAR (gol, hat-trick, defesa, pênalti, impedimento, vermelho, gol contra). **Depois das 16h o VAR roda a cada 90 s e até 40 por hora** (antes: 180 s e 20/h). Ajustável por `?vargap=` / `?varmax=`.

## LIGA CRAVADA (Vitório, 06/10/2026: "a partir do momento que divulgarmos tem que estar tudo cravado")
1. **Regras congeladas por versão:** `config/pontuacao_brasileirao.json` tem `versao_regras` (hoje `2026-10-07.1`, vigente desde 07/10/2026). Um teste automático (`rodar_testes.mjs`, seção 8e) guarda o hash do regulamento: **mudar qualquer regra sem subir a versão derruba o teste e bloqueia a publicação**. Para mudar de propósito: subir `versao_regras` e `REGRAS_VERSAO` (`functions/_lib/liga_fechamento.js`), atualizar `LOCK_HASH` no teste e avisar os gerentes.
2. **Fechamento do dia (19h30):** `cron-fechamento-dia` (chamado pelo coletor de lances) congela cada dia a partir de 06/10/2026 em `liga_dia_fechado` + `liga_fechamento` (lances que contam, pontos do dia, versão das regras). `/api/brasileirao-lances` devolve o dia fechado sem recalcular (`fechado:true`); só o fechamento usa `?ao_vivo=1`. Lance que chega depois, mudança de regra ou de supervisor NÃO mexe em dia fechado. Dias anteriores a 06/10 só fecham de propósito: `/api/cron-fechamento-dia?dia=AAAA-MM-DD&manual=1`. Reabrir = apagar a linha do dia em `liga_fechamento` (decisão do Vitório).
3. **Conferência diária contra o CEVEN:** `cron-conferencia-dia` (depois das 19h30, fatias de 60 vendedores, máx. 6 chamadas simultâneas, só leitura) compara digitado do dia e devoluções do dia: D1 x CEVEN ao vivo. Diferença > R$ 1,00 aparece em /divergencias ("Conferência do dia"). Aponta, nunca corrige sozinha.
4. **Goleadas antigas sem prova (28/09 a 05/10):** o roteiro guardado de cada dia (`varredura_central_rca.roteiro_json`) permite conferir: das 549 goleadas gravadas, só 20 têm 10+ clientes positivados; **445 lances (241 chaves únicas) com menos de 10 clientes foram retirados da liga** (`lances_excluidos_liga`, com motivo; reversível apagando as linhas). Ficaram **84 de 27/09 e 28/09 sem roteiro guardado**: sem como provar, aguardam decisão do Vitório (padrão dos dias vizinhos: ~97% não comprovadas).
5. **Score da Matriz:** líder = 100, demais proporcionais; sem trava em 0 (negativo aparece).
- **Liga oficial começa em 07/10/2026 (Vitório, 06/10/2026):** o que veio antes (28/09–06/10) é **pré-temporada**, marcada no ranking como "não vale remuneração". Os dias 27/09–05/10 foram fechados manualmente depois de retirar as 84 goleadas de 27–28/09 sem prova (43 chaves). Período de estabilidade e lista de pedidos para a próxima versão em `docs/REGISTRO_DE_ALTERACOES_LIGA.md`. Diagnóstico da fila de lances: abrir a TV com `?diag=1`.
- **Notificações (sino do CEVEN) para Master/Gerente/Supervisor (Vitório, 06/10/2026):** webhook oficial `POST {CEVEN}/api/notificacoes/webhook/{filial}` (tca1, abc1, tcv1, api1, tpa1, tcg1, tbl1, tph1, mcd1, tsj1, tbe1), cabeçalho `X-Webhook-Secret`, corpo `{origem, mensagem}`. Segredo guardado como `CEVEN_WEBHOOK_SECRET` no Cloudflare Pages (NUNCA no código; teste varre o repositório). Módulo: `functions/_lib/ceven_notificacao.js`. **A notificação vai para todos de Master/Gerente/Supervisor da filial** (não endereça uma pessoa): o texto cita o supervisor pelo nome. **Nada é enviado automaticamente ainda:** falta o Vitório definir o que, quando e para quem.
- **Notificações de lances aos supervisores — LIGADAS em 06/10/2026 (Vitório disse "liga"):** a cada hora cheia (09h–20h, minuto 04 do coletor) uma notificação por supervisor com todos os lances novos da equipe dele (`cron-notificacoes-supervisores`, interruptor `config_flags.notif_supervisores = '1'`; para desligar: `UPDATE config_flags SET valor='0' WHERE chave='notif_supervisores'`). Origem: "Brasileirão Triunfante". Cada lance é avisado uma vez (`notif_lance_enviado`); 1ª rodada do dia só a última hora. Volume: cerca de 45 notificações por hora no total (3 a 8 por filial), todas visíveis para todos de Master/Gerente/Supervisor da filial. Nome da liga: **Liga da Virada** ("Brasileirão Triunfante — Liga da Virada").
- **Notificação: negativo vai com o PORQUÊ (Vitório, 13/10/2026: "especialmente quando for cartão... tem que ir o porque; um supervisor me cobrou"):** cada cartão/pênalti/impedimento sai numa linha com o motivo da regra e o detalhe (observação do cartão, ou cliente + justificativa). ATENÇÃO vem primeiro; se não couber em uma notificação, continua em outra ("continuação 2/3"), no máximo 3 por supervisor por hora.

## 07/10/2026 (manhã) — primeiro dia oficial da Liga da Virada
- **Lance de ontem na manhã de hoje (Vitório: "tô recebendo lance de ontem agora"):** na virada do dia o CEVEN ainda serve o roteiro e a produtividade de ONTEM (ex.: check-in 10:49 registrado às 06:07). `tv-vendedor` agora descarta o roteiro quando algum cliente tem `data_visita` de outro dia ou check-in DEPOIS da hora de agora (`rota_antiga:true`, nenhum lance nasce), e até as 10h zera a produtividade do dia se o roteiro tem clientes e nenhum check-in. A auditoria lance a lance também acusa "check-in depois da hora do registro". Retirados da liga: 3 lances de 07/10 (gol_super TSJ 20, gol_super MCD 1068, impedimento TCA 380) e o gol_acrescimos TCA 380 de 06/10 (check-in de 05/10).
- **Dia 06/10 fechado e reaberto uma vez:** o 1º fechamento real (19h51) funcionou e a conferência foi completa (592/592, 2 divergências de digitado). Reabri só para tirar o gol de ontem e refechei (1.627 lances).
- **Fechamento passou para 23h30:** vendedor que sincroniza o aparelho tarde (Tania, 18h30) ainda tem os lances do dia contados. Se 23h30 passar em claro, o fechamento pega de manhã (06h–09h).
- **Ganchos horários do coletor** (notificações aos supervisores e auditoria) dependiam do minuto exato do tick e não rodaram na noite de 06/10; agora o próprio endpoint decide pelo relógio (1 envio por hora cheia; auditoria se a última tem mais de 25 min).

## 11/10/2026 — varredura central incompleta (dashboard/meta faltando) — correções
- **Sintoma:** /incentivo com 118 vendedores do Varejo "sem dashboard"; base de hoje com 195 de 596 RCAs sem `dashboard_json`.
- **Causas:** (1) etapa FRIA do tick: ~200 devoluções na frente dos dashboards com 30 s para tudo, então o dashboard só chegava na partida a frio; (2) a varredura COMPLETA gravava `null` por cima de dado bom quando o endpoint falhava; o `?forcar=1` de 11/10 piorou a base (até 249 sem dashboard, 165 sem produtividade); (3) CEVEN lento (~3,5 s por chamada) e a etapa quente só gravava no fim, então a base ficou ~40 min sem leitura nova; (4) linha sem produtividade/rota parecia "sem venda" e ficava na fila de 1/3.
- **Correções em `functions/api/cron-varredura-central.js`:** nunca grava `null` sobre dado bom; `forcar` vai primeiro em quem falta (não recomeça do início); dashboard de quem está sem ele vai primeiro (até 30/tick) com prazo próprio separado das devoluções; etapa quente grava em lotes de 18; linha sem produtividade/rota vai para a frente da fila.
- **Lição:** não usar `?forcar=1` para "popular tudo" com o CEVEN lento; a base se completa sozinha pelos ticks.

- **Causa raiz (11/10/2026):** em 09/10 o CEVEN passou a exigir o header `X-App-Secret` e a limitar chamadas POR CHAVE (HTTP 429, Retry-After ~19 s). Toda a nossa carga divide a mesma cota. O maior consumidor era o `tv-vendedor` buscando o historico de TODO cliente positivado a cada atualizacao (TVs + coletor de lances a cada 5 min). Agora: cache de 20 min no D1 (`cache_analise_cliente`); a base central e usada mesmo incompleta (so busca ao vivo o pedaco que falta, ate 30 min).
- **Meta geral a partir de outubro = soma das metas dos vendedores** (Vitorio, 11/10/2026). Base completa em 11/10: soma de todos os RCAs da base = R$ 85,1 mi (inclui supervisores/gerentes).
- **WhatsApp parado desde 09/10 (401 sem o header):** secret `CEVEN_APP_SECRET` criado no GitHub em 11/10; motor le de `process.env.CEVEN_APP_SECRET`; `pipeline/ceven_header.js` poe o header em fetch/axios. Commit dos workflows pendente com o Vitorio.

## 12/10/2026 (noite) — Representantes não são cobrados + sala de controle /saude
- **Regra do Vitório:** representante (planilha DEPARA, coluna P = "R"; 71 RCAs, ~R$ 26,9 mi de meta) **aparece nos painéis e soma meta e vendas, mas NÃO é cobrado**: sem lance, cartão, pênalti, Liga (Brasileirão, AS, Semana Invicta), incentivo, zerados nem cobrança no WhatsApp.
- **Como:** campo `vinculo` ('CLT' | 'REPRESENTANTE') e `participa` (flags) por vendedor em `config_equipe_soberana`. Regra única em `functions/_lib/participacao.js`; ligada em `equipe_ocultos` (tv-lances, brasileirao-lances), `cron-lances`, `liga-as`, `incentivo-outubro`, `cron-semana-invicta`, `cron-mapa-executivo`, motor do WhatsApp, `matrizapp.html`, `tvapp.html`. Gestão de Equipe ganhou coluna "Vínculo / Participa", filtro e card.
- **Aplicação dos 71:** `node scripts/aplicar_vinculo_representantes.js "<DEPARA.xlsx>"` (simulação com `--dry`: 66 marcados + 5 entram ocultos: 1014, 1015, 316, 392, 490). Grava na Gestão com cópia de segurança.
- **Sala de controle:** `/saude` (+ `/api/saude`, só leitura). Cada rodada da varredura grava telemetria em `saude_coleta` (chamadas, 429, 401, falhas). Sem alertas no WhatsApp (decisão do Vitório: encheria o celular).
- **Prevenção:** ver `docs/PLANO_ROBUSTEZ_E_FLAGS_2026-10-12.md` (frentes A–D) e `docs/RUNBOOK_COLETA.md`.
- **Vínculos aplicados (12/10/2026 19:14, DEPARA coluna P):** E = CLT; **R = REPRESENTANTE** (71: aparece e soma meta/vendas, não é cobrado); **P = PROMOTOR** (12: nunca aparece em painel nenhum; `mostra=false` + filtrado na Gestão); **I = INTERNO** (27: cobrado como CLT, só rotulado). Estado no ar: REPRESENTANTE 63 mostra + 8 ocultos; PROMOTOR 12; INTERNO 22.
- **Hierarquia do painel admin (`/api/admin/filiais/hierarquia`):** 1 chamada traz meta, faturado **BRUTO**, a faturar e positivação de 443 vendedores. O faturado dela = `faturado_bruto` do dashboard (o dashboard `faturado` é líquido de devoluções), por isso **não substitui** o dashboard: a varredura usa só para descobrir quem mudou e rebuscar o dashboard desses (437 iguais / 5 mudaram no 1º teste). Secrets `CEVEN_ADMIN_USER/PASS` no Cloudflare Pages; sem eles ou com falha, a varredura segue como antes.
- **Prazo do tick (medido):** com o CEVEN a ~3,5 s por chamada o tick passava de 170 s e a etapa fria (devoluções/dashboard) e a telemetria nunca rodavam (235 RCAs sem devolução). Agora prazo global de 115 s, chamadas de 12 s, trava de 170 s; tick medido em 121 s.
- **Meta de positivação de outubro = 27.000, cobrando os 110% (29.700) — Vitório, 12/10/2026.** O 27.000 é de TODOS os RCAs (não só varejo): o total nacional, a filial e o supervisor do `/incentivo` somam a positivação de todos (AS, representantes, ocultos, fora da Gestão; promotor nunca). Só o **prêmio individual** (gatilhos 1 e 2) fica restrito a varejo, ativo e não representante. A Sala de Guerra (`tv_executiva`) passou de 30.000 (setembro) para 27.000 com a leitura "% da meta" e "% dos 110%".
- **Por que os números das telas diferem do painel admin (conciliação 12/10):** faturado do admin = BRUTO (R$ 12,40 mi); Matriz = LÍQUIDO (bruto − devoluções R$ 1,01 mi = R$ 11,15 mi). Meta financeira do admin (R$ 72,9 mi) só lista os 443 vendedores sob supervisor; os 158 RCAs sem supervisor somam R$ 12,29 mi (total R$ 85,1 mi = opção A, confirmada pelo Vitório). Meta de positivação: admin (filial) 21.167 = cliente distinto; soma sob supervisor 33.404; soma de todos 37.172; oficial do incentivo 27.000.
- **Campanha VOLTA COMIGO retirada do WhatsApp (Vitório, 12/10/2026, "tirar da conta de amanhã e para sempre"; identificada pela TAG).** Saiu do motor (`pipeline/ceven_unified_engine.js`): abertura 07:45 (TPH), mensagem do gerente, painel de conquistas e totais do fechamento; o histórico do cliente deixou de ser buscado só por causa da TAG VOLTA; `config/diretrizes_operacionais.json` ficou com `campanhas_ativas: []`. Os textos antigos em `docs/DICIONARIO_CICLOS_WHATSAPP.md` e `docs/PADRONIZACAO_ENVIO_MENSAGENS_WHATSAPP.md` ficam como histórico. **Recorrência continua.**
- **Frente B — concorrência adaptativa (12/10/2026, noite):** a varredura mede o 429 de cada rodada e ajusta sozinha as chamadas simultâneas ao CEVEN (3 a 6; padrão 4; estado em `coleta_estado`, regra em `functions/_lib/concorrencia.js`, visível em `/saude`). Reduz só com 429 acima de 20%, sobe 1 a cada 3 rodadas com 429 até 5%. **Medido:** concorrência 4 = ~10% de 429 e base completa (7 leituras com +15 min); concorrência 2 = base atrasada (97+). O objetivo é cobertura, não zero 429. Aprendizado de bug: contadores da telemetria eram zerados por qualquer requisição (inclusive OCUPADO) e a gravação vinha depois da etapa do mapa; ambos corrigidos.

## 13/10/2026 (tarde) — estreia da Liga: coleta sob a trava do CEVEN e mega auditoria
- **Trava do CEVEN em `/api/rca/*`** (~3 chamadas por janela de 60 s por IP, desde ~09:49): dashboard de todos pelo admin (`view-as/rca/dashboard`, ~100/min, 90 mais antigos por rodada); produtividade com *pacing* (espera a janela dentro da rodada, 14 por rodada; pedido novo primeiro; fila por `prod_em`, nunca por `updated_at`); bloqueio persistido em `coleta_estado.ceven_ban_ate`. A sonda do /saude **não chama mais o CEVEN** (gastava a cota).
- **Digitado hoje = uma conta só** (`_lib/resumo_base.js`): Matriz, Executiva e Sala de controle somam a mesma base, na hora. Conferência por supervisor: `/api/conferencia-supervisor?filial=XXX` (o Clube da Venda agrupa por supervisor).
- **Devoluções na Liga**: o motivo da nota não era lido desde 09/10 (faltava `X-App-Secret`) → 0 Gol Contra/Vermelho de 09 a 12/10. Corrigido; **só devolução registrada no próprio dia vira lance**; até 6 motivos por rodada, notas novas primeiro.
- **Gabarito**: pendência de supervisor (0 ponto) fora do gabarito; pontos acima da regra = extra de qualificação (Prata/Ouro/Diamante/Platina), agora escrito na regra. Lance sem nome do vendedor recebe o nome da árvore do CEVEN pelo RCA gravado.
- **Mega auditoria 14:31**: 794 lances auditados, 794 aprovados; 0 lance de representante/promotor/fora da Liga/fora da árvore; 0 duplicado; 0 sem regra; pontos = regra + qualificação em 100%; /saude sem problemas; notificações com `supervisorid` saindo (201).
- **Pendente de decisão do Vitório**: 39 RCAs novos na árvore sem decisão na Gestão de Equipe (contam nos totais, não jogam); pedido ao dev do CEVEN para liberar a cota de `/api/rca/*`.

- **REPRESENTANTE LIBERADO (Vitório, 13/10/2026: "tira a trava dos representantes... o jurídico liberou"; "tudo, inclusive WhatsApp... mas precisa respeitar varejo e AS"):** representante é cobrado igual ao CLT em lances, cartões/pênaltis, Liga, incentivo, zerados, ronda da TV e WhatsApp. Entra na liga do canal dele (AS = Liga AS semanal; resto = Varejo). Promotor continua fora de tudo. Flag individual na Gestão de Equipe (participa.X = false) ainda tira quem o Vitório quiser.

- **Incidente supervisores (15/10/2026, 21h):** `/supervisores` com "login no CEVEN falhou" nas 11 filiais. Coleta RCA normal (X-App-Secret) seguia OK. Diagnóstico publicado (`motivo` no JSON): `POST /api/admin/login` do CEVEN **não responde em 15 s** (timeout) a partir do Cloudflare — mesmo endpoint que já falhou em 08/10 (HTTP 500). Falha no servidor do CEVEN, fora deste repositório. Nesta sessão o segredo `CEVEN_ADMIN_PASS` foi regravado com a senha informada pelo Vitório — conferir se é a senha do admin (e não a dos gerentes).
- **CEVEN lento (15/10/2026, 23h50) — o que mudou:** (1) `/api/tv-supervisores` e `-semana` guardam no D1 (`cache_resposta`) a última leitura boa do dia; se o CEVEN travar, devolvem essa leitura com `reserva: true` e `dado_de`, e `/supervisores` avisa a hora. Nunca dado de outro dia. (2) Login de admin: timeout 10 s, sem insistir em travamento, e espera 3 min antes de tentar de novo (as telas não ficam 30 s presas). (3) `tv-vendedor` com `central=1`: se a base do dia já tem o vendedor, o CEVEN tem 6 s; o histórico de cliente para no primeiro travamento. Matriz: TBL inteira (51) em 9 s, antes até 78 s por vendedor.
- **CAUSA REAL do incidente de 15/10 (descoberta 16/10 00h):** o CEVEN **bloqueia/trava chamadas de fora do Brasil**. As Pages Functions rodavam no data center de quem acessa — com o Vitório na Argentina, em `EZE` (Buenos Aires) — e todas as chamadas ao CEVEN (login de admin, vendedor ao vivo) travavam. Não era lentidão do CEVEN. **Correção:** `[placement] mode = "smart"` no `wrangler.toml` (o `region` fixo é ignorado pelo Pages); as Functions passaram a rodar em `GRU` (São Paulo). Conferir com `/api/onde` (deve mostrar `colo` brasileiro). A "última leitura guardada" dos supervisores foi retirada (Vitório: "o escopo é ao vivo, não posso ficar com dados defasados"). Resultado: supervisores ao vivo nas 11 filiais; TBL inteira ao vivo com 0,4 s por vendedor.
- **Virada do dia 15→16/10/2026:** a base de hoje ficou vazia de 00:00 a ~00:30 (548 às 00:54). O CEVEN devolvia 429 (cota da chave — os testes manuais da noite ajudaram a gastar) e as rodadas "completa" que esperavam a cota eram cortadas pelo agendador sem gravar. Recuperou sozinha. O /saude não alarmava fora do horário comercial e dizia "Todos os sistemas operando" com a base zerada; agora mostra "atenção" também fora do horário.

- **19/10/2026 — Vídeo dos lances travando/tela preta na TV:** vídeos reconvertidos (H.264 Main, 720p, 1,5 Mbps; 288 MB → 96 MB), o player baixa o vídeo inteiro antes de tocar, e vídeo que não começa em 10 s ou congela por 3 s segue sozinho para o VAR. O player é recriado a cada vídeo.

- **19/10/2026 — Fim de semana sem lance (Vitório: "final de semana não quero nenhum lance"):** sábado e domingo o coletor (`cron-lances`), o registro da TV (`tv-lances`) e o VAR da TV/Matriz não geram nada, igual ao feriado (`functions/_lib/feriados.js`, `ehFimDeSemana`).

- **19/10/2026 — Regras v2026-10-19.1 (Vitório): cartões do Varejo só por falta de CHECK-IN.** Amarelo às 10h (11h no fuso) = rota ativa e nenhum check-in; vermelho às 11h (12h no fuso) = continua sem nenhum check-in. Pedido de manhã não é mais cobrado e não existe mais vermelho por falta de venda. Vale desde 19/10 (hoje): os amarelos de hoje dados pela regra antiga a quem tinha visita são reprovados pela auditoria e saem no fechamento das 22h. Textos de TV, Matriz, VAR, regulamento e notificação dos supervisores ajustados. AS não muda (cartões já não valiam).

- **19/10/2026 — Marca própria em todos os acompanhamentos (Vitório):** marca própria = fornecedor 24318 (Triunfante Brasil: Bellarone, Calira, Mitbit, Skive, Zipoca — 36 produtos). PALLET MADEIRA PBR (8171, fornecedor 38779) não conta. O relatório das 10h conta Varejo E AS; TBE e TCG continuam fora (não têm marca própria no catálogo). Gol de Marca Própria segue com mínimo de R$ 50.

- **19/10/2026 — Regras v2026-10-19.2: motivos de devolução escritos com o texto exato do CEVEN.** Gol Contra (-4): CLIENTE RECUSOU MERC.S/JUSTIF., CLIENTE SEM DINHEIRO, PEDIDO DUPLICADO, COND. PAGTO. DIF. DO NEGOCIADO, PRECO DIFERENTE DO NEGOCIADO, REPR. EMITIU CODIGO\QT ERRADA. Vermelho (-10): CLIENTE NAO PEDIU. Os demais 20 motivos (falta de mercadoria, avaria, atraso, estabelecimento fechado etc.) não punem. Só texto: a regra de cálculo não mudou.

- **19/10/2026 — TV da TSJ parada (número velho + 113 lances na fila):** (1) a casca tv.html só recarregava com o VAR livre; VAR travado = nunca mais recarregava. Agora espera o VAR no máximo 3 min. (2) Fila do VAR com limite de 25: acima disso descarta os lances ruins mais antigos (continuam no diário e na Liga). Gols, marca própria, Semana Invicta e Bola Cheia nunca são descartados.

- **20/10/2026 — Amarelo errado na TSJ (vendedores com check-in às 08:26-09:50 levaram amarelo às 10h).** Causa: no caminho do admin a varredura só renovava o ROTEIRO de quem tinha pedido novo; quem visitava sem vender ficava com o roteiro da meia-noite (tudo ABERTO). Correções: (1) visitas = maior entre roteiro e produtividade.dia.visitas_na_rota (coletor, TV e Matriz); (2) varredura renova o roteiro de até 10 RCAs com rota por rodada, os mais velhos primeiro.

- **20/10/2026 (revisão) — Cartão conferido no CEVEN ao vivo:** /api/tv-lances, antes de gravar amarelo (ven10) ou vermelho de abandono (vis10/vis11) NOVO, lê o roteiro-hoje do vendedor no CEVEN; qualquer check-in = sem cartão. CEVEN sem resposta = cartão fica para a próxima rodada do coletor (5 min), nunca é perdoado. O campo visitas_na_rota da produtividade NÃO entra na decisão (Vitório: "o cara tem que ter check-in").

## 25/10/2026 — Custo Cloudflare (US$ 166,94 no ciclo 25/09–24/10)
- US$ 160 = D1 Rows Written (209M; 50M grátis). 92% vinham de cron-mapa-executivo: DELETE + regravar o mapa inteiro a cada rodada (~70M linhas/semana).
- Corrigido: grava só cliente novo ou alterado e apaga só quem saiu; trava de 2 min lê resumo_executivo_live. Resto do projeto ≈ 3M linhas/semana (dentro do grátis).
- Regra: nenhum cron pode apagar e regravar tabela; conferir semanalmente com `wrangler d1 insights --sort-by=writes`.

## 26/10/2026 — Números divergentes entre TV, PC e WhatsApp (DIAGNÓSTICO + COMPROMISSO)
Prints 07:52/07:53: TV Matriz 1/3.013 visitas e 225 zerados; PC 1/3.960 e 290; abertura WhatsApp 07:45: 4.220 (varejo) de 5.254 (total). Faturado/positivados/digitado bateram (resumo oficial único).
Causas confirmadas no código:
1. Cada navegador monta visitas/zerados vendedor a vendedor; leitura que falha some da soma sem aviso, e "11/11 filiais lidas" não enxerga isso.
2. A base única (`varredura_central_rca` no D1, `/api/central-snapshot`) JÁ EXISTE, mas TV e WhatsApp ainda caem no CEVEN ao vivo quando ela não tem o vendedor, e cada um usa um universo diferente (TV: campo da Gestão de Equipe, `total_programado`; WhatsApp: lista do disparo, contagem do roteiro com faixa fixa de IDs).
3. WhatsApp: "Total 5.254" lido de `scripts/supervisores_11_filiais_completo.json` (parado desde 23/09); "+N PDVs CNAE" = visitas × fator fixo (estimativa, proibida).
Zerados alimentam punição e a abertura vai ao CEO: tratar como prioridade máxima.
Plano (um número, um lugar):
- A. Um endpoint só (`/api/totais-dia`) calcula visitas programadas/feitas e zerados por vendedor/supervisor/filial/Brasil a partir da `varredura_central_rca`, com universo = Gestão de Equipe, e diz quantos vendedores estão cobertos. Sem cobertura total, o número sai marcado incompleto — nunca soma parcial.
- B. TV, Matriz, celular e WhatsApp leem SÓ esse endpoint para esses números (sem conta própria no navegador, sem CEVEN ao vivo).
- C. WhatsApp: remover "Total" do arquivo velho e o CNAE estimado (precisa liberação do Vitório — Projeto B).
- D. Conferência automática: a cada ciclo comparar o endpoint com o CEVEN para uma amostra; divergência vira alerta, não número.
Status 26/10: feita só a proteção "lidos X de Y vendedores" na Matriz (commit 835c90c4, não publicada). A–D pendentes.
Atualização 26/10/2026 (mesma manhã):
- Causa raiz medida: CEVEN responde 429 (Too Many Requests); roteiro gravado em fatias falha e 207 RCAs ficaram sem roteiro na base às 08h; produtividade (lida a cada rodada) cobre 341 de 351 vendedores de varejo.
- FEITO (commit bad524a4): `functions/api/totais-dia.js` = número único (programadas=total_programado, feitas=visitas_na_rota, zerado=com rota e sem digitado/positivação; universo = Gestão de Equipe varejo de campo; informa lidos/vendedores e quem falta). Matriz (cabeçalho, filial, lista de zerados), TV da filial (zerados) e abertura 07:45 do WhatsApp (geral e por gerente) leem dele. Abertura sem "de N (Total)" (somava todas as contas, outro universo) e sem "+N PDVs CNAE" (visitas × fator = estimativa).
- Correção do diagnóstico anterior: o arquivo da árvore é regenerado a cada disparo no GitHub; o problema do "Total" era o universo (todas as contas), não arquivo velho.
- ORDEM DE PUBLICAÇÃO: 1º `node publicar_tv.js` (sobe /api/totais-dia), conferir /api/totais-dia; 2º push da main (motor do WhatsApp). Ao contrário, a abertura sai "sem dado".
- Pendente: D (conferência automática com o CEVEN) e reduzir chamadas ao vivo que geram o 429.

## 02/01/2027 — TV e Matriz SEM LIGA (decisão do Vitório: "não mostra nada... nem a partir do dia 05... sem lances e sem pontuação")
- Chave única: `window.SEM_LIGA = true` em `public/animacoes/tv-animacoes.js`. Nenhum lance, VAR, ponto, score, Bola Cheia, nem botão da Liga/Champions/Regulamento.
- Quadros do Painel: meta do mês por vendedor (faturado + carteira), justificativas, digitado, pedidos de hoje na rota; opções extras: positivação e ainda sem venda. Quadro antigo salvo no navegador vira quadro de venda.
- Matriz: ranking das filiais por % da meta (faturado + carteira, GEROT); supervisores por digitado, positivações e sem venda.
- Servidor: `/api/tv-lances` não grava enquanto `champions_encerrada` estiver ativa. Histórico de 2026 preservado.
