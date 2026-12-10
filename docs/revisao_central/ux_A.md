# Parecer ux_A — Arquitetura da informação por PAPEL (10/12/2026)

Base: `public/centraljota.html` (lista `ABAS`, l. 56–71; menu ☰ l. 96–98), títulos/h1 das 14 telas, `docs/CENTRAL_JOTA_REFORMULACAO.md`. A contagem de toques foi estimada pela estrutura do código, sem medir com usuários.

## 1. Nota: 4/10
O Início está bom (resposta primeiro e faixa vermelho/amarelo). O problema é a navegação: ela foi montada na ordem em que as telas foram criadas e não pelas perguntas de quem usa. São 14 abas planas, no mesmo nível, com nomes internos ("Cérebro", "Estudos", "Sala de Controle", "Custos D1"). Três telas falam de vendedor (Equipe, Vendedores (estudo), Supervisores) e três falam do MONITOR.IA (MONITOR.IA, Cérebro, Estudos). No celular, cada destino custa 2 toques mais a rolagem de uma lista de 15 itens, e nada separa a operação do dia da manutenção do sistema. Para gerente ou supervisor a Central hoje não serve: o login é "Senha da Diretoria" (l. 52) e não há recorte por escopo.

## 2. As perguntas de cada papel e onde estão hoje

| Papel | Perguntas com que chega | Onde está hoje (toques no celular) |
|---|---|---|
| **Diretoria (Vitório)** | 1) Como estão as vendas do mês e de hoje? 2) O que está vermelho e quem responde por isso? 3) O JOTA e as fontes estão de pé? 4) Os planos de ação andaram? 5) Quanto está custando? | 1–2) Início, 0 toque. 3) Card no Início, mas o detalhe fica em Sala de Controle (2 toques + rolagem). 4) Card no Início, o detalhe não tem aba própria. 5) Custos (2 toques) |
| **Analista** | 1) Quais vendedores estão fora do padrão hoje (justificativa, positivação, +MIX)? 2) Qual alerta saiu e virou ação? 3) Quais cadastros divergem? 4) O que o JOTA respondeu errado, e quais sugestões e pedidos de acesso estão pendentes? 5) Qual tarefa da fila de dev é minha? | 1) Espalhado em Justificativas, Vendedores (estudo), +MIX e Supervisores: 4 abas, 8+ toques para cruzar. 2) MONITOR.IA, 4 seções longas. 3) Divergências, que duplica o painel de divergências da Equipe. 4) JOTA (contatos), com 3 blocos misturados. 5) Meu JOTA |
| **Gerente** (futuro) | 1) Como está a minha filial ou o meu grupo frente à meta? 2) Qual supervisor ou vendedor está mal hoje? 3) Quais clientes ficaram sem visita ou têm justificativa repetida? 4) Quais alertas recebi e o que falta fazer? | Não tem acesso. Mesmo com senha, cada tela abre com as 11 filiais e o filtro é manual em cada aba |
| **Supervisor** (futuro) | 1) Como está cada vendedor meu hoje ("436 - Nome")? 2) Quem não visitou ou justificou demais? 3) Qual o meu compromisso e o meu RET? 4) O que o JOTA me pediu para fazer? | Não tem acesso. Supervisores (compromisso e RET) mostra todos os supervisores |

**O que sobra e deve sair ou ficar escondido:** para o operacional, Custos D1, Cérebro, Estudos, Sala de Controle (detalhe técnico), Meu JOTA (fila de dev) e a parte de credenciamento do JOTA. Isso é manutenção do sistema, não decisão comercial. Fica num grupo "Sistema" visível só para a diretoria.

## 3. Os 10 problemas mais graves
1. **14 abas planas** (`centraljota.html` l. 56–71). Correção: 5 grupos (seção 4), com 2 níveis no máximo.
2. **Nomes internos** ("Cérebro", "Estudos", "Sala de Controle", "Vendedores (estudo)"). Correção: dar a cada item o nome da pergunta que ele responde ("Quem está fora do padrão", "Alertas enviados", "Saúde do sistema").
3. **Vendedor está em 3 telas** (Equipe = cadastro, Vendedores (estudo) = ficha, Supervisores). Correção: uma ficha "Pessoas" com a busca "436 - Nome" e as abas internas Resultado, Justificativas, +MIX e Cadastro.
4. **MONITOR.IA está em 3 telas** (monitoria, cerebro, estudo). Correção: uma entrada "Alertas" com o funil primeiro; Cérebro e Estudos ficam como sub-itens dentro de Sistema.
5. **Divergências aparece duas vezes** (aba própria e painel dentro da Equipe, segundo o CLAUDE.md). Correção: deixar só dentro de Equipe/Cadastro, com um contador no menu.
6. **Não há papel nem escopo**: a senha é única de diretoria (l. 52). Correção: o login define o papel e a filial/grupo/supervisor, e todas as telas abrem já filtradas. Isso exige decisão do Vitório e mexe em `functions/api`.
7. **Os cards do Início não levam ao detalhe** (Planos de ação, Champions e TVs não têm destino óbvio). Correção: todo card vira um link para a aba e o filtro certos (`#pessoas?f=TPH`).
8. **No celular, o menu ☰ é uma lista longa** (l. 29–30, 97). Correção: barra inferior fixa com 4 itens (Início, Conversar, Pessoas, Alertas) e "Mais" para o resto. Alvos de 44 px.
9. **O filtro não passa de uma aba para outra**: cada iframe tem o seu filtro de filial. Correção: um seletor de escopo na casca (filial/grupo), repassado por hash para todos os iframes (item 8 da régua).
10. **"JOTA" (contatos) mistura conversa, sugestões, pedidos de acesso e supervisores sem acesso.** Correção: conversas e sugestões vão para "Conversar"; credenciamento vai para Sistema > Acessos.

## 4. Proposta: a nova estrutura de menu (as 14 abas viram 5 grupos)

```
🏠 Início           resposta do dia (cards levam ao detalhe)
💬 Conversar        Converse comigo + conversas do JOTA + sugestões da equipe
👥 Pessoas          busca "436 - Nome" → ficha única
                    ├ Resultado (estudo-vendedores)
                    ├ Supervisores: compromisso/RET (supervisores)
                    ├ Justificativas (justificativas)
                    ├ +MIX (mix)
                    └ Cadastro e hierarquia (gestao-equipe + divergencias)
🚨 Alertas e planos alertas enviados → ação (monitoria) + planos de ação
⚙️ Sistema [diretoria] Saúde das fontes (saude) · Custos (custos-d1) ·
                    Cérebro · Estudos · Fila de dev (meu-jota) · Acessos
```

Visibilidade por papel:
- Diretoria vê tudo.
- Analista vê tudo menos Custos.
- Gerente vê Início, Conversar, Pessoas e Alertas, travado na sua filial ou grupo (TPH/MCD por gerente).
- Supervisor vê Início, Pessoas (só a sua equipe pela árvore do CEVEN admin) e Alertas.

Regras para todas as telas:
- (a) Toda tela começa com a resposta às perguntas do papel e só depois o detalhe.
- (b) O escopo vem da casca, nunca de um filtro local.
- (c) Nenhum destino fica a mais de 2 toques do Início.
- (d) O nome de cada item é a pergunta que ele responde.
- (e) Item técnico nunca aparece para gerente ou supervisor.

## 5. Roteiro de teste com usuários reais
Participantes: o Vitório, a analista e 1 gerente (TPH ou MCD), no celular, sem ajuda, pensando em voz alta. A sessão é a mesma na estrutura atual e na nova, para comparar.

| # | Tarefa | Sucesso |
|---|---|---|
| 1 | "Quanto a filial TBL vendeu no mês frente à meta?" | Chega ao número com fonte e hora em ≤ 2 toques e ≤ 20 s |
| 2 | "Qual vendedor da TPH mais justificou esta semana? Abra a ficha dele." | Encontra "código - Nome" e abre a ficha em ≤ 3 toques, sem trocar de aba para refiltrar |
| 3 | "Um alerta saiu ontem para um supervisor. Ele virou ação?" | Localiza o funil do alerta em ≤ 3 toques e diz sim/não |
| 4 | "O JOTA está respondendo agora? Alguma fonte está parada?" | Responde só pelo Início, ou em 1 toque |
| 5 | "Um vendedor aparece no CEVEN e não aparece na equipe. Resolva." | Chega à divergência dentro de Pessoas > Cadastro sem procurar em 2 lugares |

Métricas: taxa de sucesso (meta ≥ 4/5 por pessoa), toques, tempo e o número de vezes que a pessoa abriu o menu errado. Uma tarefa conta como falha se a pessoa pedir ajuda ou passar de 60 s.

## 6. As 3 primeiras ações
1. **Reagrupar o menu da casca** (`ABAS` l. 56–71) nos 5 grupos, com a barra inferior no celular. É só mudar a casca, sem reescrever nenhuma tela, e reverter é fácil.
2. **Fazer todo card do Início levar ao detalhe** e criar o escopo único (filial/grupo) por hash, passado aos iframes.
3. **Unificar Pessoas** (ficha "436 - Nome" com as sub-abas) e mover Divergências para dentro de Cadastro. Em seguida, rodar o teste das 5 tarefas antes de abrir para gerentes.
