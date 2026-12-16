# Decisões aprovadas — Central JOTA V2

## 1. Regra de Ouro: Arquitetura Multi-Escopo Única (Aprovado em 16/12/2026)
**TODA tela e TODO card da Central JOTA V2 nasce preparado para os 5 níveis de acesso:**
`Diretoria (Brasil)` → `Filial` → `Gerência (14 carteiras)` → `Supervisor` → `Vendedor`

- **Mesma tela, dado filtrado pelo escopo:** se existe um card de Faturamento para a Diretoria (Brasil), o Gerente vê a mesma tela com a Gerência dele, o Supervisor vê a equipe dele e o Vendedor vê apenas o faturamento dele.
- **Placar Secreto respeitado por papel:** quando ativo, Diretoria/Gerente veem o placar Champions; Supervisor/Vendedor veem apenas os aceleradores da Semana Final e status motivacional.
- **Diretoria / Master (Vitório e Milena):** podem navegar livremente por todos os níveis e explodir até a causa raiz (vendedor/cliente).
- **Botão `Acessos` (liberar cadastros):** aparece **somente** para Vitório e Milena (`perfil === 'master'`).

## 2. Menu lateral / gaveta mobile e Topo (Aprovado em 15–16/12/2026)
1. **Cabeçalho do menu:** avatar oficial do **JOTA** + título **Central JOTA** + logo oficial **Triunfante**, usuário logado e escopo ativo (ex.: `Vitório Neto · Brasil (14 carteiras)`).
2. **Lista limpa em `MÓDULOS` (7 itens principais):**
   - `Início · Visão Geral` (Tela inicial por cards — Ver e Agir)
   - `Painel Varejo`
   - `Operação & GEROT`
   - `Cérebro & MONITOR.IA`
   - `Champions`
   - `Gestão`
   - `Sistema`
3. **Tema Claro / Escuro:** controle **dentro do Menu** (padrão claro oficial Triunfante: `#F0F2F4`, `#FFFFFF`, `#262626`, `#6B7275`, `#C1121C`, fonte `Inter`).
4. **Rodapé fixo `Universo Único`:** contadores padronizados (ativos / total · Champions · supervisores) + horários das 3 fontes (`GEROT · Clube · CEVEN`).
5. **Barra do topo (enxuta, mobile-first, sem cortar texto):**
   - `☰` Menu · `← Voltar` (no drill-down) · Escopo/Título · `🔔 Alertas` · `🔐 Acessos` (só Vitório e Milena) · `💬 JOTA`.
   - **Sem botão manual "Atualizar":** o app atualiza automaticamente em segundo plano de forma inteligente (5 min, apenas com a aba visível, lendo cache D1 — sem gastar leituras à toa).

## 3. Tela Inicial — Filosofia "Ver e Agir" por Cards (Aprovado em 16/12/2026)
- **Zero tabela aberta de cara:** a tela inicial exibe exclusivamente **cards executivos verticais** (padrão limpo do print do JOTA V1, com faixa lateral semafórica verde/amarela/vermelha).
- **Explosão progressiva por clique (piores no topo):** clicar em qualquer card explode o detalhe **no mesmo padrão de cards**, ordenado do **pior score/desempenho no topo**, descendo `Brasil → 14 Gerências → Supervisores → Vendedores → Causa Raiz (Dia a dia)`.
- **Botões de ação rápida dentro do card:** permitem explodir diretamente casos críticos monitorados (ex.: `Zerados`, `Zero Check-in`, `Justificativas`, `Pedido a Digitar`, `Bloqueados`).

### Os 7 Cards da Tela Inicial:
1. **CARD 1 — Venda Hoje:** Digitado (`R$`), Qtd. Pedidos, Ticket médio, `% Execução` **Varejo e AS separados** (visitas realizadas/programadas), **Zerados Varejo × AS**, **Zero Check-in Varejo × AS**, **Conversão real da rota (%)**, **Justificativas hoje (total + sem check-in + Pedido a digitar 2d+)** e **Pedidos bloqueados hoje (`R$`)** — com botões de explosão direta (`14 Gerências`, `Zerados`, `Zero Check-in`, `Justificativas`, `Ped. a Digitar`, `Bloqueados`).
2. **CARD 2 — GEROT Faturamento:** Faturado (`R$` e `%`), Carteira (`R$`), Captação (`Fat+Cart` e `%`), Tendência GEROT (`R$` e `%`), Necessidade/dia útil, Piores gerências na tendência + botões (`14 Gerências`, `Indústrias`).
3. **CARD 3 — GEROT Positivação:** Positivados vs Meta (`%`), Com Carteira (`%`), Recorrência (`%`), Mix médio (`SKU/cli`), Cadastros no mês, Piores gerências + botões (`14 Gerências`, `+MIX`).
4. **CARD 4 — Champions:** Placar Secreto + Acelerador do dia (`2x→5x`), Gols × Faltas, Líderes/Piores do escopo (respeitando ocultação por papel) + botões (`Placar`, `Lances`, `Regras`).
5. **CARD 5 — JOTA (Adoção & Uso):** Adoção 7d por papel (Gerente/Supervisor/Vendedor), mensagens hoje/mês, horário de pico, uso `+MIX` (JOTA × Admin) e correlação rápida com GEROT + botões (`Uso × GEROT`, `Conversar`).
6. **CARD 6 — MONITOR.IA & Cérebro:** Vendedores em risco (`nota ≥ 4`), envios **reais** vs sombra/bloqueados (zero fake news), focos prescritivos cumpridos e planos de ação (sempre no vendedor: abertos, vencidos, fechados) + botões (`Risco`, `Planos`, `Envios`).
7. **CARD 7 — Fontes, TVs & Custos (Diretoria/Gestão):** Frescor das 3 fontes (`GEROT`, `Clube`, `CEVEN`), TVs online/total, leituras/custo D1 + freio, travas WhatsApp e status Clarity + botões (`Saúde`, `Custos`, `Divergências`, `Travas`).
