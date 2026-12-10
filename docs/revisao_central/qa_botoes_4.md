# QA botão por botão — grupo 4 (MONITOR.IA, Cérebro, Estudos, Sala de Controle, Custos)

Data: 10/12/2026, site real (ceven-cftv-matrix.pages.dev/centraljota). Testado em 390x844 e 1366x800 com Playwright, usando a trava da base: toda chamada não-GET para /api foi bloqueada e devolvida como `{"ok":true}` falso.
Scripts, resultado bruto e prints: `C:\Users\vitorio.neto\AppData\Local\Temp\claude\s\429367014229\scratchpad\qa\grupo4\` (run.cjs, res.json, prints\).

## 1. Contagem

| | Controles distintos | Testados | OK | BUG | GRAVA (bloqueado) | Não testados |
|---|---|---|---|---|---|---|
| MONITOR.IA | ~34 (6 fixos + ~14 regras × seletor/Testar) | 8 | 2 | 3 | 6 POST bloqueados | ~26 (cada regra redesenha a lista depois do POST) |
| Cérebro | 5 + filtro | 5 | 3 | 2 | 0 (todos são GET) | 0 |
| Estudos | 1 seletor + 1 link + 19 "comentar" + 19 "enviar" | 40 | 40 | 0 | 0 (enviar com texto vazio não chama nada) | enviar com texto preenchido |
| Sala /saude | 6 links | 6 | 5 | 1 | 0 | — |
| Custos | 0 controles | tela | 1 | 0 | 0 | — |
| **Total** | | **~60** | **~51** | **6** | **6** | |

Nenhum erro de JS nas 5 telas e nenhuma rolagem lateral em 390 px.

## 2. Tabela por tela

### MONITOR.IA (`public/monitoria.html`)
| Controle | Deveria | Aconteceu | Status | Print |
|---|---|---|---|---|
| Carregar a tela | Funil + 4 indicadores | `/api/monitoria-funil` deu **500 em 9 de 11 chamadas** ("D1_ERROR: D1 DB is overloaded") e os indicadores aparecem como **R$ 0 / 0% (0/0) / R$ 0 / 0 horários** | BUG | prints/bug_monitoria_390_0.png |
| 🧠 Rodar Varredura Analista IA | POST acao=analista | POST bloqueado. **Sem confirmação**. Mensagem "Analista IA: undefined/undefined analisados (undefined)" (vem da resposta falsa, mas mostra que a tela não confere os campos) | GRAVA + BUG leve | bug_monitoria_390_0 |
| ⚙️ Controles Técnicos (summary) | Abre o painel | Abre | OK | — |
| Seletor do celular de teste | Troca o número | Troca (2 opções) | OK | — |
| 🧪 Simular Onda 1 | POST simular | Bloqueado, "Simulação concluída: undefined regras" | GRAVA | bug_monitoria_390_3 |
| ⚡ Detectar Eventos | POST detectar | Bloqueado, "Eventos: undefined" | GRAVA | bug_monitoria_390_4 |
| 👥 Piloto Supervisores | POST ciclo_supervisores | Bloqueado | GRAVA | bug_monitoria_390_5 |
| 🚨 Enviar Alertas Tempo Real | POST detectar com envio de WhatsApp | Bloqueado. **Um toque manda WhatsApp de verdade, sem confirmação** | GRAVA + BUG grave | — |
| Gráfico por hora (depois do recarregamento) | Barras por hora | Aparece "**undefined NaNh**" no fim do eixo | BUG | bug_monitoria_390_5 |
| Seletor de modo por regra (OFF/SIMULACAO/PRODUCAO) e 📲 Testar | POST config/simular | O primeiro foi bloqueado; os outros sumiram porque a lista é redesenhada depois de cada POST. Mudar o seletor já grava, sem confirmar (inclusive para PRODUCAO) | GRAVA, não testado um a um | — |

### Cérebro (`public/cerebro.html`)
| Controle | Deveria | Aconteceu | Status |
|---|---|---|---|
| Filial | Relê só a filial | GET `?ler=1&filial=TSJ` 14,8 KB 0,46 s | OK |
| Dia | Relê o dia | OK em 1366. Em 390 deu **500** (`/api/cerebro`) e a lista não avisou | BUG |
| Filtro de nota | Filtra no navegador | OK, sem rede. Sobrevive à troca de filial | OK |
| Ler agora | GET `?todas=1` (lê as 11 filiais) | **500 nas duas larguras** (testado 1 vez em cada). Não há trava, então é processamento pesado de dia, por GET. A tela recarrega como se tivesse dado certo | BUG + RISCO |
| Pontaria do dia | GET `?avaliar=dia` | 390: 200 + alert "Sem dado…". 1366: **500**, e o alert diz a mesma coisa "Sem dado para medir" (esconde o erro) | BUG leve + RISCO |
| Indicadores do topo | Valor ou "—" | `${v ?? 0}` mostra 0 quando falta o dado (linha 87) | BUG (regra de negócio) |

### Estudos (`public/estudo.html`)
| Controle | Deveria | Aconteceu | Status |
|---|---|---|---|
| Seletor de estudo | Troca o estudo | Só há 1 opção | OK |
| Link 👥 Vendedores | /estudo-vendedores | Link válido | OK |
| 19× "Criticar / comentar" | Abre a caixa | Abre | OK |
| 19× Enviar com a caixa vazia | Não envia | Não chamou nada | OK |
| Obs.: a aba Estudos deixa o iframe do MONITOR.IA vivo, que continua chamando `/api/monitoria-funil` (500) e `/api/monitoria` em segundo plano | — | — | observação |

### Sala de Controle (`public/saude.html`)
| Controle | Aconteceu | Status |
|---|---|---|
| Gestão de Equipe, Central do JOTA, Fontes, Custos D1, Divergências | Links válidos | OK |
| PAINEL PARA PRINT (/TVS) | **O elemento some antes do clique**: `carregar()` redesenha tudo a cada 15 s (linha 175), então o toque pode cair no vazio ou num elemento diferente | BUG leve |
| `/api/tv-ping` | 500 uma vez (1366), sem aviso na tela | observação |

### Custos (`public/custos-d1.html`)
Não tem controles. `/api/telemetria-custo` 0,5 KB em 0,3 s, sem texto quebrado e sem rolagem lateral. OK.

## 3. Bugs por gravidade

**Grave**
1. **Botões que enviam WhatsApp ou mudam regra para PRODUCAO sem confirmar.** Reproduzir: MONITOR.IA › Controles Técnicos › "🚨 Enviar Alertas Tempo Real", 📲 Testar ou o seletor de modo. Um toque já faz o POST. Correção: `if (!confirm('Enviar alertas reais por WhatsApp agora?')) return;` em `detectar(true)` (monitoria.html:184), em `testarRegra` (161), em `salvarModo` quando o modo for PRODUCAO (153) e em `rodarAnalista` (203).
2. **O funil do MONITOR.IA está fora (500, D1 overloaded) e os indicadores mostram R$ 0 / 0% em vez de "sem dado".** Reproduzir: abrir MONITOR.IA. Correção: em monitoria.html:296-311, `brl(v)` e os indicadores devem mostrar "—" quando `v == null` ou quando o funil falhou (não usar `Number(v || 0)`). No servidor, `functions/api/monitoria-funil.js` precisa de consulta mais leve ou de resposta guardada em cache (ela dispara "too many resources in 10 s").
3. **"Ler agora" do Cérebro dispara a leitura das 11 filiais por GET (`?todas=1`), em horário comercial, e deu 500.** cerebro.html:109-113 ignora a resposta. Correção: tratar `r.ok` e mostrar o erro; passar para POST com trava ou limitar a uma filial; no servidor, impedir chamadas repetidas em poucos minutos.

**Média**
4. O Cérebro mostra 0 no lugar de dado ausente (`${v ?? 0}`, cerebro.html:87). Trocar por `v ?? '—'`.
5. Trocar o dia no Cérebro em 390 deu 500 e a lista seguiu com o dia anterior, sem aviso. Correção: em `carrega()` (cerebro.html:76-79) mostrar `st` = "erro ao ler o dia X" e limpar a lista.
6. A Pontaria esconde o erro 500 atrás de "Sem dado" (cerebro.html:115-117). Distinguir "erro do servidor" de "sem dado".
7. O gráfico por hora do MONITOR.IA mostra "undefined NaNh" (barra sem hora) depois de recarregar. Filtrar os itens sem `hora` em `graficos(d)` (monitoria.html, perto da linha 255).

**Leve**
8. As mensagens das ações mostram `undefined` quando a resposta vem incompleta (monitoria.html:165-209). Usar `?? '—'`.
9. A Sala redesenha os links a cada 15 s (saude.html:175), então o toque pode se perder. Redesenhar só os quadros de dados, não o cabeçalho e os links.
10. Iframes de abas antigas continuam consultando o servidor (MONITOR.IA segue chamando o funil com 500 enquanto o usuário está em Estudos). Parar o `setInterval` quando o iframe estiver oculto (`document.hidden`).

## 4. Pesos das APIs (tamanho transferido, comprimido)

| API | KB | Tempo | Observação |
|---|---|---|---|
| `/api/cerebro?ler=1` (todas as filiais) | **131,5** | 1,1 s | O maior. Os ~860 KB suspeitos devem ser o tamanho descomprimido. Pesado para celular: o JSON inteiro é desenhado de uma vez e ainda é relido a cada 5 min (cerebro.html:121). Sugestão: paginar ou mandar por filial e trazer `sinais`/`salvar` só ao abrir o cartão |
| `/api/cerebro?ler=1&filial=X` | 14,8 | 0,46 s | ok |
| `/api/cerebro?todas=1` / `?avaliar=` | — / 0,3 | 500 / 0,3-1 s | processamento pesado por GET |
| `/api/estudo?id=influencia_venda` | 12,4 | 0,4 s | ok |
| `/api/monitoria` | 7,1 | **3,0-5,0 s** | lento |
| `/api/monitoria-funil?dias=30` | 2,5 (quando responde) | **2,8-5,1 s**, 500 em 9 de 11 | instável |
| `/api/saude` | 2,5-3,2 | **2,1-3,6 s**, a cada 15 s | lento e frequente: 15 s é demais no celular |
| `/api/tv-ping` | 1 | 0,3-1,7 s | 1 erro 500 |
| `/api/telemetria-custo` | 0,5 | 0,3 s | ok |

Risco registrado: "Ler agora" (`?todas=1`) foi clicado 1 vez em cada largura (2 no total) e "Pontaria" (`?avaliar=`) também 2 vezes. Os POSTs foram todos bloqueados (6 por largura).
