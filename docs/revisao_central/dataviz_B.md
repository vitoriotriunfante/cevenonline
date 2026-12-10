# Parecer dataviz_B — Tabelas, rankings e gráficos (10/12/2026)

Escopo: estudo, estudo-vendedores, justificativas, mix, supervisores, monitoria, cerebro, divergencias, custos-d1 (leitura do código em `public/`; sem dados reais).

## 1. Nota: 4,5 / 10
O conteúdo é bom: rankings que podem ser ordenados (estudo-vendedores, justificativas, mix), barras simples em CSS (monitoria, justificativas), cores ok/med/ruim e "—" quando falta valor. Mas **nenhuma tabela foi pensada para 390 px**. As tabelas largas têm `white-space:nowrap` e não têm rolagem (`overflow-x`) nem versão em cartão. Os números saem formatados de 4 maneiras diferentes, o alinhamento tabular (`tabular-nums`) só existe em 3 telas, os totais quase nunca aparecem e duas telas transformam "sem dado" em zero.

## 2. Os 10 problemas mais graves
1. **"Sem dado" vira R$ 0 / 0 (regra inviolável).** `divergencias.html:52-53`: `brl = (Number(x)||0)` e `nv` iguais; `custos-d1.html:95-114`: `(x || 0).toLocaleString`. Um valor nulo aparece como "R$ 0,00". **Correção:** usar o helper único `fmt.brl(v)`, que devolve "—" para null/undefined/NaN (ver §3).
2. **estudo-vendedores: ranking de 15 colunas sem rolagem.** Linhas 21 e 101-106: `nowrap` em todas as células e `#lado` sem `overflow-x`; no celular a tabela vaza da tela ou espreme tudo. Esconder `.so-lista` na ficha não resolve a lista. **Correção:** abaixo de 640 px, trocar por cartão: linha 1 "436 - Nome · Fil · Canal" e o Score grande à direita; linha 2 com 4 chips (Fat tend. · Pos · Recomp · Eficácia) coloridos; o resto num "ver mais". A ordenação passa para um `<select>` "Ordenar por" no topo, porque cabeçalho clicável não existe no cartão.
3. **justificativas: ranking de 8 colunas sem rolagem e sem total.** Linhas 21 e 99-100. **Correção:** cartão "Nome" + "% justificou" grande + barrinha; abaixo, "% sem check-in" (vermelho) e "comprou 7d" (verde); "Motivo nº 1" em linha própria. Primeira linha fixa "Total do filtro", com os mesmos números do bloco KPI.
4. **Mapa de calor por hora em estudo-vendedores (l.185) e "Dia da semana" em justificativas (l.127):** tabelas horizontais de 15 e 7 colunas. No celular, **transpor**: uma linha por hora/dia, com uma barra horizontal e o %.
5. **Quatro formatadores diferentes.** Valores: `rs` arredonda sem centavos (estudo-vendedores:69), `brl` com 2 casas (divergencias:52), `brl` arredondado (monitoria:295), `toFixed(1)` com ponto decimal (estudo-vendedores:138, mix). Datas: `d.slice(8)/d.slice(5,7)` (justificativas:130), `split('-').reverse()` (monitoria:260, mix:293), `toLocaleString` sem fuso (divergencias:166). **Correção:** um único `public/js/fmt.js` (§3) importado por todas as telas.
6. **Números sem alinhamento tabular.** Só supervisores, divergencias e custos-d1 usam `tabular-nums`. Nas colunas de rankings os dígitos "dançam". **Correção:** `td.n, th.n { text-align:right; font-variant-numeric:tabular-nums }` no CSS comum.
7. **Totais ausentes.** Os rankings de estudo-vendedores, justificativas, mix (xTab/tv/pares) e divergencias não têm linha de total/média. Sem ela, não se compara o vendedor com a filial. **Correção:** linha "Filial/Brasil" fixa no topo (`position:sticky`) com a SOMA bottom-up (nunca rateio) e, nas taxas, a razão das somas, não a média das porcentagens.
8. **Ordenação padrão e indicação de ordem.** justificativas ordena `?? -1`, o que manda "sem dado" para o meio quando a ordem é crescente. estudo-vendedores usa ±1e9 (correto). A seta ▲▼ fica colada ao texto e não tem `aria-sort`. **Correção:** "sem dado" sempre no fim, nos dois sentidos; `aria-sort` no th; ordem inicial = a pergunta da tela (pior primeiro em justificativas/score, maior em custos).
9. **mix.html: 24 tabelas e 8 gráficos SVG/mapa em uma página** de 1185 linhas. `compGrid` exige `minmax(420px,…)` (l.40), o que estoura em 390 px até o breakpoint de 1100. A comparação A×B de "Todos os indicadores" (l.580) é uma tabela de 3+ colunas. **Correção:** `minmax(0,1fr)` e, no celular, comparação como lista "Indicador: A | B" com uma barra dupla; mapa recolhido atrás de um botão.
10. **Gráficos de monitoria/cérebro sem eixo nem valor.** monitoria:272-283: as barras por dia e por hora têm largura relativa ao máximo, mas a escala não aparece e o valor não está escrito em cada barra; a meta "80% até 13h" é só texto. **Correção:** rótulo numérico no fim de cada barra, linha de referência tracejada na meta (13h) e cor única por série (avisados cinza, melhoraram verde). Em estudo.html (markdown → tabela, l.20) o `display:block` na `table` funciona, mas some a largura 100%: envolver numa `div` com rolagem e deixar a primeira coluna fixa.

Observação sobre cerebro e supervisores: já usam cartões e KPIs, o padrão certo. Falta só o formatador comum. O cerebro ainda tem `toLocaleString` sem casas fixas no ticket (l.96).

## 3. Proposta: padrões para todas as telas
**A. Formatação pt-BR (arquivo único `fmt.js`)**
- `null/undefined/NaN` → "—" sempre. Nunca `|| 0`.
- R$ em ranking/KPI: `R$ 12.345` (sem centavos); acima de 100 mil, `R$ 1,2 mi` / `R$ 345 mil` nos cartões, com o valor completo no `title`. R$ em conferência/divergência: 2 casas.
- Inteiros: `toLocaleString('pt-BR')`, com separador de milhar.
- %: 0 casas em rankings, 1 casa só quando a diferença importa (taxa de conversão); vírgula decimal (`toLocaleString(...,{maximumFractionDigits:1})`) e nunca `toFixed`. A variação vem em p.p. com sinal: "+3 p.p.".
- Datas: `dd/mm` dentro do mês corrente, `dd/mm/aa` fora dele; mês "dez/26"; hora "14h30". Sempre `timeZone:'America/Sao_Paulo'`. "Atualizado há 12 min" + hora absoluta no `title`.
- Pessoas: "436 - Nome" sempre, código primeiro.

**B. Tabela → cartão (abaixo de 640 px)**
- Até 4 colunas numéricas: mantém a tabela, com a 1ª coluna fixa (`position:sticky;left:0`) e rolagem horizontal visível (sombra na borda).
- 5 colunas ou mais: vira cartão. Título = entidade ("436 - Nome · TPH"). Número-herói = a métrica da ordenação atual, grande e à direita. Até 4 chips com o semáforo. "Mais" mostra o resto como lista rótulo: valor.
- A ordenação sai do `<th>` e vai para um `<select>`, mais um botão ↑↓.
- Matrizes (hora × indicador, dia da semana): transpor para linhas com barra.

**C. Regras de leitura**
- Números alinhados à direita com `tabular-nums`; texto à esquerda.
- Cada ranking tem linha de total/referência fixa (soma bottom-up; taxa = razão das somas).
- Destaque = só cor de semáforo no número que foge da meta, mais negrito na coluna da ordenação. Nada de colorir a linha inteira.
- Gráfico certo para a pergunta: ranking → barra horizontal ordenada; evolução mês/dia → linha ou colunas com rótulo no último ponto; composição (motivos) → barra 100% ou lista com barras, nunca pizza; comparação A×B → barras pareadas. Toda barra traz o valor escrito, e meta = linha de referência.
- Mostrar sempre a base: "n = 1.234 clientes × dia" junto da %.

## 4. As 3 primeiras ações
1. Criar `public/js/fmt.js` + CSS `td.n` comum e trocar todos os `|| 0` de divergencias/custos-d1 por "—" (corrige a regra inviolável).
2. Converter os rankings de estudo-vendedores e justificativas em cartões abaixo de 640 px, com select de ordenação e linha de total fixa.
3. Transpor as matrizes (hora/dia da semana) e pôr rótulos e linha de meta nas barras de monitoria. Depois, o mobile do mix (`minmax(0,1fr)` e comparação em lista).
