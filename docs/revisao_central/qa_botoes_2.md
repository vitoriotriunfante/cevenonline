# QA botão por botão — grupo 2 (Vendedores, Supervisores, Justificativas)

Data: 10/12/2026, entre 15h e 16h. Site real `https://ceven-cftv-matrix.pages.dev/centraljota`, Chrome via Playwright, telas de 390x844 e 1366x800.
Trava ligada: toda chamada não-GET para /api foi bloqueada. Só o botão **Gravar** da ficha tentou gravar (6 vezes, `POST /api/estudo-vendedores`), e as 6 tentativas foram bloqueadas.
Scripts e logs ficam em `%TEMP%\claude\s\429367014229\scratchpad\qa\grupo2\` (teste.cjs, extra.cjs, ficha.cjs, cards.cjs; saídas out*.txt, extra1366.txt, cards390.txt). Os prints estão em `...\qa\grupo2\prints\`.

## 1. Contagem

| Tela | Controles testados | OK | BUG | GRAVA (bloqueado) |
|---|---|---|---|---|
| Vendedores (/estudo-vendedores) | 98 (3 meses, 5 filiais, supervisor, 5 buscas, 6 presets, preset com filial, 15 colunas x 2 ordenações, 6 fichas de 6 filiais, 7 cartões x 3 fichas, clique em cliente, ← lista, hash) | 84 | 8 | 6 (Gravar) |
| Supervisores (/supervisores) | 17 | 14 | 3 | 0 |
| Justificativas (/justificativas) | 33 | 27 | 6 | 0 |
| **Total** | **148** | **125** | **17** | **6** |

Rolagem lateral (T.estoura): nenhuma nas duas larguras. Também não apareceu NaN, undefined, null ou `[object Object]` em nenhuma tela.

## 2. Tabela por tela

### Vendedores
| Controle | Deveria | Aconteceu | Status | Print |
|---|---|---|---|---|
| Carga | lista do mês | 397 vendedores (dez/26) | OK | — |
| Mês nov/out/dez | trocar o mês | 455 / 439 / 397 | OK | — |
| Filial TBL/MCD/TPH/ABC/Todas | filtrar | 30 / 35 / 66 / 29 / 397 vendedores | OK | — |
| Supervisores com filial TBL | só os de TBL | 10 opções, das quais 3 sem nome (41, 44, 68) e "91 - Gerente Tbl" | BUG (B7) | — |
| Supervisor 111 (TBL) | filtrar | 7 linhas | OK | — |
| Supervisor "68" (Todas as filiais) | vendedores do 68 | 0 linhas. Há 11 opções com value=68 e 2 com value vazio | BUG (B6) | — |
| Busca "jeferson", "103", "JEFERSON JUSTINO", "zzzzqq" | filtrar | 2 / 1 / 1 / 0 | OK | — |
| Preset 5 piores | 5 por filial | 55 (5 x 11) | OK | — |
| Preset Justifica sem check-in | só quem justifica sem check-in | 380 de 397: só tira quem não tem dado e ordena; continua mostrando quem tem 0% | BUG leve (B9) | — |
| Preset Prioridade / Com plano aberto | filtrar | 2 / 3 | OK | — |
| Monitorar planos | lista de planos | abre a lista de planos, sem erro | OK | 1366_planos.png |
| Filial MCD + 5 piores | o filtro continua | MCD mantido, 5 linhas | OK | — |
| Ordenar as 15 colunas (▲/▼) | ordenar | as 15 ordenam e "—" fica no fim | OK | — |
| Qualquer controle depois de um 500 da API | aviso, depois volta | `TypeError: Cannot read properties of undefined (reading 'filter')` a cada busca, preset ou ordenação; a tela trava até recarregar | BUG (B2) | 1366_estudovend_8..16.png |
| Carga com 500 | aviso e opção de tentar de novo | mês e filial ficam VAZIOS (selectOption dá timeout) e não há botão para tentar de novo | BUG (B3) | 1366_estudovend_1..3.png |
| Abrir ficha (TPH-103, API-272, TCV-363, TCA-1190, MCD-1064, TCG-458) | abrir | abre, hash #FIL-RCA correto | OK | — |
| Ficha com 500 (TCV-363 numa rodada) | aviso e botão de voltar | só a caixa de erro, sem "← lista" (main fica `ficha`) | BUG (B4) | 1366_estudovend_19.png |
| Cartões IVs, Evolução, Visitas, Justif. seguidas, +30 dias, Cérebro, Plano (3 fichas) | abrir o bloco | os 21 abrem, sem erro de JS nem texto ruim | OK | — |
| Clique em cliente nas Justif. seguidas | mostrar as justificativas | não mudou nada visível em 3 de 3 fichas (o texto diz "clique no cliente para ver cada justificativa") | BUG a conferir (B10) | — |
| Gravar (prioridade) | gravar | POST bloqueado pelo QA; grava sem pedir confirmação e sem motivo | GRAVA | — |
| ← lista | voltar à lista | volta (main=lista) | OK | — |
| Hash direto `#FIL-RCA` no carregamento | abrir a ficha | abre | OK | — |
| Trocar o hash com a página aberta | abrir a outra ficha | continua na ficha anterior (falta `hashchange`) | BUG leve (B11) | — |

### Supervisores
| Controle | Deveria | Aconteceu | Status | Print |
|---|---|---|---|---|
| Carga | hoje e semana | 70 linhas na semana; 503 em `/api/tv-supervisores` (7x na 1ª carga da sessão) | BUG (B5) | — |
| Filial TBL/MCD/TPH/TSJ/Todas | filtrar | 6 / 7 / 13 / 5 / 70 | OK | — |
| Busca "a" / "zzqq" | filtrar | 65 / 0 (aparece "Sem supervisores") | OK | — |
| Só pendentes on/off | só pendentes | filtra os cartões de hoje (texto 16494 → 13641) e o contador "49 de 69" não muda; a tabela da semana não muda | OK (mas ver B12) | — |
| ◀ Semana / Semana ▶ | trocar de semana | 30/11–04/12 ↔ 07–11/12; a filial continua | OK | 1366_sup.png |
| Semana ▶ na semana atual | travar | o botão continua ativo e não faz nada | BUG leve (B12) | — |
| Atualizar com MCD | recarrega e mantém o filtro | MCD mantido | OK | — |
| Tela cheia | tela cheia | fullscreen=true | OK | — |

### Justificativas
| Controle | Deveria | Aconteceu | Status | Print |
|---|---|---|---|---|
| 7/15/30/60 dias | recarregar | OK quando a API responde | OK | — |
| Dias com 500 | aviso | a tabela ANTIGA fica na tela com o novo período escolhido; daí em diante todo filtro, nível ou ordenação dá `D.rota is not iterable` e nada muda | **BUG grave (B1)** | 1366_justif_20..47.png |
| Filial TBL/MCD/Brasil | filtrar | OK | OK | — |
| Motivo (select) | filtrar | OK; a lista não tem "Pedido A Digitar", que aparece na ficha | divergência (D3) | — |
| Ver por Filial/Gerente/Supervisor/Vendedor | trocar o nível | 11 / 13 / ~100 / 534 linhas | OK | — |
| Ordenar 8 colunas ▲/▼ | ordenar | todas ordenam | OK | — |
| Descer até o vendedor (TSJ → Saldanha → 67 Julio → vendedor) | descer um nível | Gerente(1) → Supervisor(6) → Vendedor(10) | OK | 1366_justif_drill.png |
| Link para a ficha (último nível) | abrir a ficha | `/estudo-vendedores#TSJ-11` (window.open `_self`) | OK | — |
| Padrões: dia da semana | seg→sex | colunas em ordem alfabética: QUARTA, QUINTA, SEGUNDA, SEXTA, TERCA | BUG (B8) | — |

### Conferência entre telas
| Número | Tela A | Tela B | Resultado |
|---|---|---|---|
| TPH-103: clientes na rota, 60 dias | ficha Visitas: 156 | Justif. 60d, nível vendedor: 156 | bate |
| TPH-103: % justificou / % comprou | ficha: 33 de 156 = 21% / 3% | Justif.: 21% / 3% | bate |
| Período "60 dias" (TPH-103) | ficha: "18/11 a 01/12" | Justif.: "2026-10-11 a ontem" | **D1: o rótulo da ficha diz 60 dias, mas o período mostrado é de 2 semanas e termina em 01/12** |
| Vendedores da TPH | Vendedores: 66 | Justif.: "TPH (109 vend.)" | **D2: universos diferentes**. No Brasil são 397 x 534 |
| Supervisores TBL | Supervisores: 5 com nome | Vendedores (select): 10 (inclui 41, 44, 68 sem nome e "Gerente Tbl") | **D4** |
| Motivos | ficha: tem "Pedido A Digitar" | Justif.: não tem | **D3** (confirmar se é de propósito) |

## 3. Bugs por gravidade

**Grave**
- **B1. Justificativas mostra dado velho depois de um erro.** Para reproduzir: troque "dias" quando a API der 500 (aconteceu 4x em 1 hora). A tabela de 7 dias continua na tela com "15 dias" selecionado, e depois disso todo clique dá `D.rota is not iterable`. A tela mostra um número errado como se valesse para o período escolhido.
  Correção: `public/justificativas.html:73-74`. No erro, limpar `$('tab')`, `$('motivos')` e `$('padroes')` e mostrar o aviso no lugar da tabela. Na linha 88 (`desenha`), sair cedo com `if (!D || D.erro || !Array.isArray(D.rota)) return;`.
- **B2. Vendedores trava depois de um 500.** Para reproduzir: com a API em 500, digite na busca, clique num preset ou ordene. Aparece `TypeError ... reading 'filter'` em `filtrados()`.
  Correção: `public/estudo-vendedores.html:108` (`desenha`). Sair cedo com `if (!D || !Array.isArray(D.vendedores)) return;`.
- **B5. A API dá 500/503 com frequência.** `/api/estudo-vendedores` e `/api/estudo-justificativas` deram 500 em cerca de 1 de cada 4 cargas entre 15h e 16h, e `/api/tv-supervisores` deu 503 sete vezes numa carga. A função não tem try/catch geral. Precisa olhar o log do Pages (provável CPU ou D1).
  Arquivos: `functions/api/estudo-vendedores.js`, `functions/api/estudo-justificativas.js`.

**Média**
- **B3. Carga inicial com erro deixa a tela sem saída.** Mês e filial ficam vazios porque só são preenchidos no sucesso, e não há botão de tentar de novo. Arquivo: `public/estudo-vendedores.html:90-93`.
- **B4. Ficha com erro não tem "← lista".** Arquivo: `public/estudo-vendedores.html` (função `ficha`, primeira linha com `F.erro`). Incluir o botão de voltar na caixa de erro.
- **B6. Select de supervisor com valor repetido.** Há 11 opções com value `68` (uma por filial) e 2 com value vazio. Escolher "ABC · 68" filtra 0 vendedores, e uma opção vazia equivale a "Todos". Correção em `public/estudo-vendedores.html:94`: value = `filial|sup_cod`, descartar `sup_cod` vazio, e comparar `filial|sup_cod` em `filtrados()` (linha 100).
- **B8. Dia da semana em ordem alfabética.** A API manda o nome (QUARTA...), então `NOM[d]` não acha e `.sort()` põe em ordem alfabética. Correção em `public/justificativas.html:132/137`: ordenar por uma lista fixa `['SEGUNDA','TERCA','QUARTA','QUINTA','SEXTA','SABADO','DOMINGO']`.

**Leve**
- **B7. Supervisores sem nome no select.** Códigos 41, 44, 68 e o gerente aparecem como supervisor (D4). Fonte: `D.supervisores` em `functions/api/estudo-vendedores.js`. Usar a árvore do CEVEN admin.
- **B9. O preset "Justifica sem check-in" quase não filtra** (380 de 397). Correção em `public/estudo-vendedores.html:103`: usar `v.jsc_pct > 0`, ou um corte de 20%.
- **B10. Clicar no cliente das "Justificativas seguidas" não mostra nada visível,** e o texto da tela promete mostrar cada justificativa. Conferir o handler no bloco `seg` da ficha (`public/estudo-vendedores.html`, na área do bloco 185+).
- **B11. Falta `hashchange`.** Trocar o #FIL-RCA com a página aberta não troca a ficha. Correção: `public/estudo-vendedores.html:242`, adicionar `window.onhashchange`.
- **B12. Supervisores: "Semana ▶" fica ativo na semana atual e não faz nada.** "Só pendentes" não muda o contador nem a tabela da semana, só os cartões de hoje. Arquivo: `public/supervisores.html:122/135`. Desabilitar o ▶ quando `ref` for a semana atual e deixar claro no rótulo que o filtro vale só para hoje.
- **D1. O rótulo "Visitas (60 dias)" não bate com o período "18/11 a 01/12".** Arquivo: `public/estudo-vendedores.html:155/185`. Mostrar o período real no cartão, ou corrigir o recorte na API.
- **D2/D3.** Vendedores tem 397 vendedores e Justificativas tem 534 (TPH: 66 x 109). Justificativas também não tem o motivo "Pedido A Digitar". É preciso decidir qual é o universo de cada tela e escrever isso na tela.

## Resumo
1. Testei 148 controles: 125 OK, 17 bugs ou divergências, 6 tentativas de gravar bloqueadas. Nenhuma rolagem lateral, NaN ou undefined.
2. O mais grave: Justificativas mantém a tabela antiga depois de um 500 e mostra números do período errado (B1).
3. A API de Vendedores e Justificativas dá 500 em cerca de 25% das cargas, e as duas telas travam até recarregar (B2, B3, B5).
4. O select de supervisor em Vendedores tem valores repetidos (68 x11): escolher um deles mostra 0 vendedores (B6).
5. O dia da semana em Justificativas está em ordem alfabética (B8). O preset "sem check-in" quase não filtra (B9).
6. Os números da ficha batem com Justificativas (TPH-103: 156 / 21% / 3%). Os universos não batem: 397 x 534 vendedores, supervisores 5 x 10, e o período "60 dias" da ficha mostra 18/11–01/12.
