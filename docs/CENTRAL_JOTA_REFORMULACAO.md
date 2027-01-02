# Central JOTA — reformulação tela por tela (início 10/12/2026)

Pedido do Vitório (10/12/2026): "deixar todas as telas da central do jota reformuladas e mobile responsive... vai indo tela por tela... sem pressa...
faz e valida... tudo pensando em UI/UX, qualidade das informações e usabilidade, e tudo mais que um sistema nível NASA precisa ter".

## Régua (toda tela só é dada como pronta se passar em tudo)

**Informação**
1. Todo número diz de onde vem e de quando é (fonte + hora). Sem dado = "sem dado", nunca número plausível.
2. Primeiro a resposta (o que está bom/ruim e quanto), depois o detalhe. 3 a 5 destaques no topo, não 30.
3. Cor tem significado fixo: verde = no ritmo, amarelo = atenção, vermelho = ação agora. Nunca cor decorativa em número.
4. Vendedor/supervisor sempre "436 - Nome". Datas em dd/mm, valores em R$ com milhar.

**Uso**
5. Funciona em 360–430 px (celular) sem rolar para o lado; tabelas largas viram cartões ou rolam dentro da própria caixa.
6. Alvos de toque ≥ 44 px; texto ≥ 14 px; contraste legível no escuro.
7. Carregando / erro / vazio têm mensagem própria (nunca tela em branco ou "undefined").
8. Filtro e seleção sobrevivem ao recarregar (hash/URL) e à atualização automática de 2 min.
9. Ação perigosa pede confirmação; ação feita mostra o resultado.

**Validação (antes de publicar)**
10. Print em 390 px e em 1366 px conferido.
11. Dado conferido contra a fonte (D1/GEROT/CEVEN) em pelo menos 1 caso real.
12. `testes/rodar_testes.mjs` verde.

## Ordem e estado

| # | Tela | Estado |
|---|------|--------|
| 0 | Casca (menu de abas, login, app instalável) | ✅ 10/12: menu ☰ no celular, PWA, print 390 px conferido |
| 1 | Início (+ Converse comigo) | ✅ 10/12 (Onda 0 feita: dado sem 0, fuso SP, cards botão, sem travar): estado real do WhatsApp + modo da trava no card JOTA; faixa diz QUAIS cards estão vermelhos; linha "em construção" removida; planos com hora; conversa com negrito na tela; print 390 px conferido. Falta: validar no site após publicar |
| 2 | JOTA (/contatos) | — |
| 3 | Equipe (/gestao-equipe) | — |
| 4 | Divergências | — |
| 5 | MONITOR.IA | — |
| 6 | Cérebro | — |
| 7 | Estudos | — |
| 8 | Vendedores (estudo) | — |
| 9 | +MIX | — |
| 10 | Supervisores | — |
| 11 | Sala de Controle | — |
| 12 | Custos | — |
| 13 | Meu JOTA | — |
| 14 | Justificativas | — |

## Decisões do Vitório (10/12/2026, após revisão dos 12 especialistas + gerente sênior)
Plano completo: docs/revisao_central/GERENTE_SENIOR.md (Ondas 0–3).
1. **Tema:** os dois (escuro e claro), com botão para a pessoa escolher; destaque = vermelho do JOTA #c8102e.
2. **Celular:** barra fixa embaixo (Início, Conversar, Pessoas, Alertas, Mais) no lugar do ☰.
3. **Abas:** nomes de tarefa aprovados (JOTA→Conversas, MONITOR.IA→Alertas, Cérebro→Regras dos alertas, Sala de Controle→Saúde dos dados, Meu JOTA→Minhas mensagens) e 5 grupos (Início / Conversar / Pessoas / Alertas e planos / Sistema).
4. **Voz do JOTA no WhatsApp:** junto com a Central (não em trilha separada): tirar "A diretoria acompanha", "❌" ao lado do nome e tom de ordem; criar o parabéns quando o foco é cumprido. Nada sai enquanto wa_trava_total = 'on'.
5. Pendente: login por perfil antes de abrir para gerentes (recomendação: sim) e o significado de "TMF".

## Celular: regras fixas (02/01/2027)
Pedido do Vitório: "tem 500 filtros e a informação que é o mais importante tem 5% da tela", "fica pior quando clica na vendedora, que daí concorre as informações", "isso vale pra tudo".
Um módulo só (`public/central-celular.js` + `.css`), que a Central injeta em toda aba (`vestirAba`). Aba nova já nasce certa; não repetir regra de celular dentro de cada tela.
1. **Filtros em gaveta.** Na tela ficam a busca, o botão Filtros e as etiquetas do que está valendo (✕ tira). O cabeçalho (`header`, `.filtros`, `.ctl`, `.barra`, `.fbar`) vira a gaveta sozinho. Exceção: classe `no-cel`.
2. **Lista ou ficha, nunca as duas.** A ficha esconde lista, filtros e abas. ‹ Lista, o ← da Central e o voltar do aparelho retornam ao mesmo ponto.
3. **Uma rolagem.** Abas em uma linha; recolhem ao descer.
4. **Ranking compacto** (`rankingHtml`) no lugar de cartão grande em todos os níveis: gerências → supervisores → vendedores → ficha.
5. **Mês atual por padrão**, com seletor. Mês fechado mostra o faturado final, sem tendência nem "falta por dia". A cor compara com a parte do mês que já passou.
6. **Dia sem rota regular** (feriado, fim de semana, recesso): sem score, visitas, zerados nem check-in.
7. **Champions** fora da tela inicial, do menu, dos atalhos e dos menus do JOTA (vendedor e supervisor). Arquivo só para master, em Sistema.
