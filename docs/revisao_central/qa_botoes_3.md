# QA botão por botão — grupo 3 (+MIX, Gestão de Equipe, Divergências) — 10/12/2026

Site real `https://ceven-cftv-matrix.pages.dev/centraljota`, Playwright headless, 390x844 e 1366x800, com trava que bloqueia todo não-GET em /api. Scripts e prints: `C:\Users\vitorio.neto\AppData\Local\Temp\claude\s\429367014229\scratchpad\qa\grupo3\` (varre.cjs, eq.cjs, res.json, prints\).

## 1. Contagem
- Controles testados: 42 distintos (11 +MIX, 25 Equipe incl. linhas, 2 Divergências, x2 larguras quando aplicável)
- OK: 30 · BUG: 6 · Não clicável pelo teste (botão encoberto/desabilitado): 3
- **Nenhuma gravação escapou**: 0 chamadas não-GET registradas; nenhum botão gravou por GET. Todos os botões de gravação pedem antes a senha por `prompt()` (respondido "cancelar").

## 2. Tabela por tela

### +MIX (`/mix`)
| controle | deveria | aconteceu | status | print |
|---|---|---|---|---|
| Select mês (Dez/Nov…) | trocar mês | erro JS `Cannot read properties of null (reading 'vendedores')`, tela não renderiza o mês | BUG | mix_390_0.png, mix_1366_0.png |
| Resumo / Estudo / Explorar / Gráficos / Comparar / Vendedores / Quinzenas | trocar aba | trocou, sem NaN, sem estouro | OK | — |
| Filial / Supervisor / Tipo de cliente | filtrar | filtrou, sem erro | OK | — |
| Tema dentro da casca | claro | fundo claro (#EEF3FA) | OK | mix_390_ini.png |

### Gestão de Equipe (`/gestao-equipe`)
| controle | deveria | aconteceu | status | print |
|---|---|---|---|---|
| Tela inteira | seguir tema claro da casca | fundo escuro (#070B14) dentro da casca clara | BUG | equipe_390_ini.png |
| Login da tela | entrar com a sessão da Central | mostra "Logado como Vitório Neto (Diretoria)" sem pedir — OK; porém cada gravação pede a senha de novo por prompt() | BUG (UX) | — |
| Central de Aprovações (0) | abrir fila | clique não acontece (elemento não recebe clique; provavelmente desabilitado com 0, sem indicação visual) | ? | — |
| Novo Vendedor (Direto) | abrir modal | abre `modal-novo-vend`; Esc não fecha e o modal cobre todos os outros botões | BUG leve | eq_NovoVendedor.png |
| Brasileirão / Apresentação | abrir | não clicável pelo locator `button` (provavelmente link) — não verificado | ? | — |
| Conciliação GEROT | abrir modal | abre `modal-conciliacao` + prompt de senha | OK / GRAVA (pede senha) | eq_ConciliaoGEROT.png |
| Salvar no CEVEN (Master) | gravar | prompt de senha; cancelado → nada enviado | GRAVA (bloqueado antes) | — |
| Salvar Metas | gravar | idem | GRAVA (bloqueado antes) | — |
| Atualizar / Exportar JSON | recarregar / baixar | sem erro | OK | — |
| Filtros Filial / Canal / Status / Vínculo | filtrar | filtram, sem erro | OK | — |
| Select canal na linha (VJ…) | mudar canal | nada gravado (sem chamada) | OK | — |
| "Incluir (MOSTRA)" das divergências com o CEVEN | gravar | prompt de senha; nada enviado | GRAVA (bloqueado antes) | — |
| Ao carregar | — | `500 /api/equipe-solicitacoes` nas duas larguras | BUG | — |

### Divergências (`/divergencias`)
| controle | deveria | aconteceu | status | print |
|---|---|---|---|---|
| Campo "Senha da Diretoria" | não pedir de novo dentro da Central | pede senha de novo (campo password já vem preenchido do sessionStorage) | BUG (UX) | diverg_390_ini.png |
| Select Filial (390) | filtrar | 2x `500 /api/divergencias` (1366 e 2ª tentativa: ok — intermitente) | BUG | diverg_390_0.png |
| Cartões (156 / 75 / 23 / R$ 0,00) | abrir lista | não são clicáveis (0 elementos com onclick) — só números | ? (confirmar se deveria) | — |
| "Faturado no mês fora da Gestão" | valor | R$ 0,00 — conferir se é zero real ou ausência de dado | suspeito | diverg_390_ini.png |
| Texto técnico | linguagem de negócio | "No banco e fora da Gestão", "item 1" | menor | — |

Em nenhuma tela: NaN/undefined/null visível nem rolagem lateral a 390.

## 3. Bugs por gravidade
1. **Alta — +MIX troca de mês quebra.** Reproduzir: +MIX → select de mês → Novembro. `public/mix.html:278-282` zera `D` e só preenche se o fetch dá ok; o render seguinte (`:293`, `:330`) usa `D.vendedores` sem checar. Correção: se `D` ficar null, mostrar "sem dado para este mês" e não renderizar; conferir por que o arquivo/endpoint do mês não responde.
2. **Alta — `500 /api/equipe-solicitacoes`** em toda abertura da Gestão (Central de Aprovações provavelmente vem daí, mostrando "0" que pode ser falso). Ver `functions/api/equipe-solicitacoes.js`; e na tela mostrar "sem dado" em vez de 0.
3. **Média — `500 /api/divergencias` intermitente** ao trocar filial (390). Ver `functions/api/divergencias.js`; tela deve avisar o erro.
4. **Média — Gestão de Equipe escura dentro da casca clara** (`public/gestao-equipe.html`, CSS raiz): ler `cj_tema`.
5. **Média — senha pedida de novo** (prompt na Equipe, campo em `public/divergencias.html:43,170-174`): usar a sessão da Central.
6. **Baixa — modal Novo Vendedor não fecha com Esc/clique fora** (`public/gestao-equipe.html:629`).
7. **A confirmar** — Central de Aprovações com 0 não clica sem aparência de desabilitado; Brasileirão/Apresentação não testados (não são `<button>`); cartões de Divergências não abrem lista.
