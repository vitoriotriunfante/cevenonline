# Central JOTA — revisão completa e nova arquitetura (11/12/2026)

Pedido do Vitório (11/12/2026): "pensaria como se fosse um projeto novo... entraria aba por aba, menu por menu, função por função, clique por clique...
criaria uma árvore e entenderia todo o contexto... uma aba para gestão de tudo (acessos...), uma para vendedor, uma supervisor, uma gerentes, +MIX,
uma que monitora custos, TVs, conexões... reveja tudo!"

Inventário feito entrando na Central publicada (robô, só leitura), aba por aba e sub-aba por sub-aba, mais a leitura das 35 páginas de `public/`.

## 1. Árvore de HOJE (o que existe e onde)

```
Central JOTA (16 abas em 5 grupos)
├─ Início ............ cartões: Vendas do mês, JOTA, TVs, Pedidos de hoje, MONITOR.IA, Fila, Fontes, Planos, Adoção, Custos, Champions
├─ Conversar
│  ├─ Conversas (/contatos) ── tela antiga inteira dentro, com SENHA PRÓPRIA e 11 sub-abas:
│  │     Painel(=Início, escondido) · Conversas · Sugestões · Contatos · Pedidos de acesso · Sem acesso · Liberações(/liberacoes)
│  │     · MONITOR.IA(=Alertas, escondido) · Disparos · Guia e figurinhas(/cardapio)
│  └─ Minhas mensagens (/meu-jota) ── SENHA PRÓPRIA de novo
├─ Pessoas
│  ├─ Pessoas (/pessoas) ── novo: equipe + contatos + acessos
│  ├─ Vendedores (/estudo-vendedores) ── ficha, score, prioridade, planos
│  ├─ Supervisores (/supervisores) ── compromisso matinal + RET da semana
│  ├─ Justificativas (/justificativas) ── ranking por filial/gerente/supervisor/vendedor
│  └─ +MIX (/mix) ── SENHA PRÓPRIA (mix-login); 7 sub-abas
├─ Alertas
│  ├─ Alertas (/monitoria) ── funil, alertas no ar, acompanhamento por filial, mensagens do analista, controles técnicos
│  ├─ Regras dos alertas (/cerebro)
│  └─ Estudos (/estudo)
└─ Mais
   ├─ Equipe (completa) (/gestao-equipe) ── SENHA/IDENTIFICAÇÃO PRÓPRIA; aprovações de gerentes, novo vendedor, metas por grupo, conciliação GEROT
   ├─ Divergências (/divergencias) ── decisões de cadastro + auditoria lance a lance + conferência do dia (Liga)
   ├─ Saúde dos dados (/saude) ── fontes, TVs, metas por filial (tabela por filial!)
   └─ Custos (/custos-d1)

Fora da Central (soltas): brasileirao (Champions), liga-as, incentivo, fontes, tvs, tv/tvapp/matrizapp/tv_executiva (TVs),
jota-painel, liberacoes, cardapio, passaporte-jota, matinal, painel-gerente-matinal, apresentacao-diretoria, mobile, index, teste-*
```

## 2. Problemas encontrados (clique por clique)
1. **Cinco telas pedem senha de novo dentro da Central**: Conversas, Minhas mensagens, +MIX, Equipe (identificação) e os pedidos dos gerentes em Divergências.
2. **Repetidos**: Painel do JOTA = Início; MONITOR.IA dentro de Conversas = Alertas; Contatos/Pedidos de acesso/Sem acesso/Liberações = Pessoas;
   Equipe (completa) x Pessoas x Divergências decidem a mesma coisa (mostra SIM/NÃO) em três lugares; tabela por filial escondida na Saúde dos dados.
3. **Números desencontrados**: vendedores 651 (Equipe) · 655 (Pessoas) · 416 (Vendedores) · 388 (Adoção); supervisores 67 (Início) · 61 (Supervisores) · 85 (Pessoas).
   Cada tela conta um universo diferente e não diz qual.
4. **Não existe tela de Gerente/Filial**: o gerente não tem "a minha filial" — o dado está espalhado (Saúde, Divergências, Justificativas).
5. **Champions fora da Central** (classificação, lances, auditoria, conferência ficam em Divergências e no /brasileirao).
6. **Layout**: telas com visual próprio (cabeçalhos, botões de tema, atalhos que abrem outra tela dentro da tela), títulos apagados em Alertas.

## 3. Nova árvore proposta (cada coisa num lugar só)

```
Central JOTA
├─ 🏠 Início ........ gráficos e análises do dia/mês: vendas x meta, pedidos, positivação, Champions (pódio), alertas do dia, o que fazer agora
├─ 🧑‍💼 Vendedores ... lista + ficha única do vendedor: vendas, rota, justificativas, +MIX, Champions, plano de ação, conversa com o JOTA
├─ 👔 Supervisores .. compromisso matinal e RET, equipe dele (nota de cada vendedor), alertas recebidos e o que virou ação
├─ 🏢 Gerentes/Filiais  por filial (e grupo): vendas x meta, positivação, supervisores, ranking, justificativas, divergências da filial
├─ 🧩 +MIX .......... uso da lista, conversão, quem usa mais vende melhor
├─ 🏆 Champions ..... classificação (vendedor/supervisor/filial), lances do dia, auditoria e conferência
├─ 🤖 JOTA .......... conversas, sugestões, minhas mensagens, disparos, alertas do MONITOR.IA (funil + regras + estudos), guia e figurinhas
├─ ⚙️ Gestão ........ Pessoas (equipe, contatos, Champions SIM/NÃO, CLT/PJ, celular, acessos, pedidos de acesso), decisões de cadastro
│                    (divergências com o CEVEN), aprovações dos gerentes, metas por grupo, liberações
└─ 🛰️ Monitor ....... saúde das fontes (GEROT, Clube, CEVEN), TVs ligadas, WhatsApp/conexões, custos do banco, ritmo dos lances
```
Regras da nova árvore: **um login só** (o da Central) · **cada número diz o que conta** ("416 com venda no mês, de 655 cadastrados") ·
**nenhuma tela dentro de tela** · **visual único** · cada decisão (mostra, canal, vínculo) é tomada em um lugar só (Gestão → Pessoas).

## 4. Ordem de execução
1. Menu novo com os 9 grupos (sem perder nenhuma tela: o que ainda não foi refeito abre no grupo certo).
2. Login único: as 5 telas com senha própria passam a aceitar a sessão da Central.
3. Gestão: Pessoas recebe pedidos de acesso, sem acesso e liberações; Equipe (completa) e Divergências viram sub-abas de Gestão.
4. Gerentes/Filiais (tela nova, com a tabela por filial que hoje está escondida na Saúde).
5. Champions dentro da Central.
6. Números com o mesmo universo e legenda em todas as telas.
7. Início com gráficos (régua de UI/UX e identidade do JOTA).
