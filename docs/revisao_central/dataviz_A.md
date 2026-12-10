# dataviz_A — Indicadores e KPIs (perfil Stephen Few / painel executivo)

## 1. Nota: 4,5 / 10
Os dados são honestos ("sem dado" em vez de número inventado) e cada cartão do Início traz a fonte. Mas visualmente o painel ainda **é texto organizado em caixas**, não um painel de indicadores. Não há como comparar nada sem ler tudo: a meta aparece entre parênteses e a tendência vem numa linha qualquer; não aparece Brasil nem a melhor filial; em lugar nenhum se vê tendência no tempo. A cor de status aparece até em cartão que não tem meta. Cada tela formata R$ e % de um jeito, e a hora dos dados às vezes não aparece.

## 2. Os 10 problemas mais graves

1. **Cartão "Vendas do mês" com o número principal soterrado** (`public/centraljota.html` ~l.131-138). O cartão tem 8 linhas de texto e o dado decisivo (tendência 69,8% da meta) está na 2ª linha, em fonte de corpo. Correção: número principal = **tendência % da meta**, com bullet chart (realizado | tendência | marca da meta | ritmo ideal de hoje). Embaixo, em duas linhas: "Faturado R$ 13,00 mi de R$ 70,00 mi" e "Precisa R$ 7,01 mi/dia · 6 dias úteis". O resto vai para a Sala de Controle.
2. **Cor sem significado** (Início). Ficam com borda verde cartões sem meta nem limite, como Adoção, Champions e Custos (`cor:'v'` fixo, l.152/171/175). Correção: um cartão que não tem limite definido fica **neutro (cinza)**. O verde só aparece quando um limite escrito foi atingido. Cada cartão declara o limite no código (`limite:{amarelo, vermelho, regra}`) e o mostra no tooltip.
3. **Faixa de alertas que só conta, sem dizer o quê** (print: "2 alerta(s) vermelho(s)"; l.183-190). Ela mostra quantidade e nome do cartão, mas não o fato nem a ação. Correção: no padrão de faixa da seção 3, cada alerta vira uma linha "o quê · quanto · desde quando · abrir".
4. **Sem comparação Filial x Brasil x Melhor.** "Piores na tendência: TBE 24,8%…" (l.138) não tem referência. Na Sala de Controle (`saude.html` l.114-121) a tabela de filiais tem barra de % meta, mas não mostra Brasil nem a melhor filial e não está ordenada. Correção: ordenar por % de tendência, linha de referência do Brasil e da melhor filial em toda barra, e substituir a tabela por **barras horizontais por filial** (11 linhas), com a meta como marca vertical.
5. **Formatos inconsistentes.** `centraljota.html:116` usa "R$ x,xx mi" e cai para R$ inteiro abaixo de 1 mi. `saude.html:66-67` repete as duas funções com outro nome. `estudo-vendedores.html:66` arredonda % para inteiro, enquanto o Início usa 1 casa. Custos escreve "0,2 mi linhas", com "mi" de linhas convivendo com "mi" de reais. Correção: um `public/formatos.js` único (ver seção 3) e um só "mi" por unidade ("0,2 mi de linhas lidas" ou "200 mil linhas").
6. **Hora da fonte ausente ou ambígua.** "Adoção (D1)" e "Custos (telemetria)" não dizem a hora. Fila e MONITOR.IA também não. Champions mostra "14:01:00" com segundos, e a faixa mostra a hora do navegador (l.194), não a do dado. Correção: todo cartão tem rodapé "Fonte · HH:MM" com a hora do dado. Passou do limite de atraso da fonte (GEROT 20 min, Clube 30 min), o rodapé fica âmbar com "há 47 min".
7. **Supervisores fala em "falha ao consultar o CEVEN"** (`supervisores.html` l.124), mas a fonte é `/api/tv-supervisores*`. Correção: o nome da fonte vem da API (`fonte`, `lido_em`), nunca escrito à mão. A tela também não tem tendência: a semana é uma tabela. Correção: **matriz de pontos** por supervisor × 5 dias (cheio/vazio/vermelho) para compromisso e RET, com a % da semana ao lado.
8. **Ficha do vendedor (`estudo-vendedores.html` ~l.130-138): as 4 metas do RV vêm como números soltos**, sem a meta visível e sem histórico, embora `f.meses` exista. Correção: 4 bullet charts (fat, positivação, recompra, mix), cada um com **sparkline dos últimos 6 meses** e o valor da filial e do Brasil como marcas cinza. O score vai junto, com uma sparkline mensal.
9. **Justificativas (`justificativas.html` l.42-60) é ranking em tabela + KPI em texto.** Correção: barra empilhada 100% por filial (comprou / justificou / nada), ordenada pela % de justificativa, com a linha do Brasil. Os motivos viram barras horizontais com o top 8 e "outros". A tabela fica atrás de "ver lista".
10. **Custos (`custos-d1.html` l.50-100) mede linhas, não dinheiro, e tudo em tabela.** O painel que importa ao dono é R$/US$ por dia (incidente de US$ 170 em out/2026). Correção: KPI "custo estimado hoje e no mês" em US$, com a fonte da tarifa citada; só calcular se a tarifa estiver no código, senão mostrar "sem dado". Junto, sparkline de 30 dias de linhas lidas/gravadas com o limite marcado e barras com o top 5 de rotas. A tabela de lances por hora vira um histograma de 24 colunas.

## 3. Proposta — padrões obrigatórios

**Cartão de KPI (componente único `kpi(c)`):**
```
┌ Título curto ─────────────── Fonte · 14:04 ┐
│ 69,8%  da meta (tendência)      ▼ -3,1 pp  │  ← 1 número (32px), unidade pequena, variação vs ontem
│ ▓▓▓▓▓▓▓▓▓▓░░░░░|░░  bullet: real/tend/meta │  ← gráfico de 1 linha (bullet ou sparkline)
│ Brasil 69,8% · Melhor TCV 91% · Você —     │  ← comparação fixa
│ Faturado R$ 13,00 mi de R$ 70,00 mi        │  ← no máximo 2 linhas de contexto
└ status: borda 4px só se houver limite ─────┘
```
Regras: **1 número principal por cartão**, com no máximo 2 linhas de apoio, e o detalhe fica na tela de destino. A variação sempre traz a base ("vs ontem", "vs mesmo dia do mês anterior"). Sem dado = "sem dado" em cinza, sem barra.

**Faixa de alertas:** fica no topo, com até 3 linhas visíveis e "+N" para o resto. Formato: `● [Filial/área] fato com número · desde HH:MM · ação →`, por exemplo "● Vendas: tendência 69,8% da meta (limite 90%) · abrir Sala". Vermelho = ação agora, âmbar = acompanhar. Sem alertas, a faixa vira uma linha fina cinza "Nada fora do limite · dados de 14:04". Nada de faixa verde gigante.

**Cor:** vermelho #c8102e fica para a marca e para o crítico, âmbar para atenção, e verde só quando a meta for batida. Todo o resto em escala de cinza. Os limites ficam num só lugar (`regras.js`), alinhados aos que `estudo-vendedores.html:67` já usa (≥100% / ≥85%), e entram em todas as telas. Ícone ou texto acompanha a cor, por acessibilidade.

**Formatos (`formatos.js`):** R$ ≥1 mi → "R$ 13,0 mi" (1 casa nos cartões, 2 nas tabelas). R$ ≥1 mil → "R$ 950 mil". % com 1 casa. Pontos percentuais como "pp". Inteiros com separador pt-BR. Hora "HH:MM" no fuso de SP. Vendedor/supervisor "436 - Nome".

**Gráficos que substituem tabelas:** bullet chart para meta (vendas, RV, positivação); sparkline de 6 meses ou 30 dias em todo KPI com histórico; barras horizontais ordenadas para filiais, motivos e rotas de custo; barra empilhada 100% para o funil de visita; matriz de pontos para a semana de supervisores; histograma para lances por hora. A tabela continua existindo como "ver lista", nunca como primeira vista.

**Densidade no celular:** 1 coluna, cartão com até 120 px de altura, 6 cartões acima da dobra, ordenados por gravidade e depois por importância fixa (Vendas sempre primeiro entre os de mesma cor).

## 4. As 3 primeiras ações
1. Criar `public/formatos.js` + `kpi()` + `faixaAlertas()` e aplicar no Início (problemas 1, 2, 3, 5 e 6).
2. Sala de Controle: trocar a tabela de filiais por barras ordenadas com as marcas de meta, Brasil e melhor filial (problema 4).
3. Ficha do vendedor: 4 bullets do RV com sparkline de 6 meses a partir de `f.meses` (problema 8).
