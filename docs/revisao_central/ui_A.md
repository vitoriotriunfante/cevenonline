# Revisão UI — Perfil A (identidade visual e design system)

Data: 10/12/2026. Base: print real do Início (desktop), mascote em `public/jota/figurinhas/`, CSS das 14 telas em `public/`.

## 1. Nota do estado atual: 4/10

O conteúdo é rico e o modo escuro é legível. Visualmente, porém, são 14 sites diferentes:
- **O vermelho da marca `#c8102e` não aparece em nenhuma das 14 telas** (grep = 0). A cor de destaque da casca é verde (`#22c55e`), a do Equipe/Sala de Controle é ciano (`#38bdf8`) e a do +MIX é roxo (`#a855f7`).
- São 4 famílias de fonte (system-ui, Segoe UI, Inter + Chakra Petch + JetBrains Mono, monospace) e 6 raios diferentes (4, 6, 8, 9, 10, 12, 14 e 999 px).
- O JOTA (contatos.html) é **claro** (`#f1f4f8`/`#fff`) dentro de uma casca **escura**.
- O mascote, que é o ativo de identidade mais forte, não aparece no painel.

## 2. Os 10 problemas mais graves

1. **Marca ausente** (todas as telas). Verde, ciano e roxo fazem o papel de "primária". **Correção:** a primária passa a ser `#c8102e`, usada no logo, na aba ativa e no botão principal. O verde fica só para "ok/meta".
2. **Verde com dois sentidos** (centraljota.html). A aba ativa e as bordas dos cards "OK" usam o mesmo `#22c55e`. **Correção:** aba ativa em vermelho da marca; o verde só como status.
3. **Tema misto** (contatos.html claro x resto escuro). **Correção:** um tema escuro único via tokens. O claro fica opcional, pelo mesmo conjunto de variáveis (`[data-tema=claro]`).
4. **Menu de 14 abas em uma linha** (centraljota.html). No desktop ocupa a largura toda; no celular vira ☰ sem agrupamento. **Correção:** agrupar em 4 seções (Hoje: Início/JOTA/Alertas; Equipe: Equipe/Divergências/Supervisores/Vendedores; Inteligência: MONITOR.IA/Cérebro/Estudos/+MIX/Justificativas; Sistema: Sala de Controle/Custos/Meu JOTA). No celular, barra inferior com 4 ícones + "Mais".
5. **Card de KPI sem hierarquia** (Início, card "Vendas do mês"). O número principal quebra a linha ("R$ 13,00 mi (18,6% da meta R$ 70,00 mi)") e vem seguido de 8 linhas de texto do mesmo peso. **Correção:** usar o componente KPI (valor em 28px, rótulo em 12px, no máximo 3 linhas de apoio, barra de progresso para a meta) e mandar o detalhe para um "ver mais".
6. **Cards de alturas desiguais e vazios** (Início, linha 1: TVs/Adoção com 70% de área vazia). **Correção:** grid `auto-fit minmax(280px,1fr)` com `align-items:start`. O card de vendas ocupa 2 colunas.
7. **Fontes e pesos misturados** (gestao-equipe.html usa Chakra Petch "gamer"; os títulos do Início usam peso 900 arredondado; contatos usa monospace). **Correção:** uma família só, Inter (com fallback system-ui), mais números tabulares (`font-variant-numeric: tabular-nums`). Monospace só para IDs e logs.
8. **Emojis como ícones** (títulos dos cards: 💰📺🏆📋). Renderizam diferente no Windows, Android e iOS e destoam do mascote 3D. **Correção:** um set de ícones de linha (Lucide, 20px, traço 1.75) num sprite SVG local.
9. **Status só por cor** (bordas vermelho/laranja/verde e bolinha 🔴). **Correção:** componente Alerta com cor + ícone + palavra ("CRÍTICO", "ATENÇÃO", "OK"), por acessibilidade e para leitura rápida no sol.
10. **Mascote fora do produto** (figurinhas existem só para o WhatsApp). **Correção:** usar o JOTA em 3 lugares: no login (01_oi_eu_sou_o_jota), nos estados vazios ("0 em aberto" com 08_fechou_o_dia) e em metas batidas (07_meta_batida). Sempre pequeno (96 a 160px), nunca decorativo em tela de trabalho.

Extras menores: o banner de alerta em vermelho saturado `#7f1d1d` em largura total compete com a marca (usar a superfície de alerta abaixo); os carimbos de fonte ("GEROT · 14:04") estão em 11px cinza-azulado, com contraste baixo (usar `--txt-3` com no mínimo 4.5:1).

## 3. Design system mínimo — "JOTA DS"

Um único arquivo `public/jota-ds.css`, importado por todas as telas. Nenhuma tela declara cor, raio ou fonte própria.

### Cores (tema escuro padrão)
| Token | Hex | Uso |
|---|---|---|
| `--marca` | `#c8102e` | logo, aba ativa, botão primário |
| `--marca-hover` | `#a50d26` | hover/pressionado |
| `--marca-suave` | `#c8102e1f` | fundo de chip/aba ativa |
| `--bg` | `#0e1116` | fundo da página |
| `--sup-1` | `#161b22` | card |
| `--sup-2` | `#1f2630` | card elevado, hover, cabeçalho de tabela |
| `--borda` | `#2b3340` | divisórias |
| `--txt-1` | `#f2f4f7` | texto principal |
| `--txt-2` | `#b4bcc8` | texto secundário |
| `--txt-3` | `#8892a0` | carimbos, legendas |
| `--ok` | `#2fb36b` | meta batida, no ar |
| `--atencao` | `#f2a533` | atenção |
| `--critico` | `#ef4b5a` | alerta (distinto do vermelho da marca: mais rosado e claro) |
| `--info` | `#4aa3df` | links, informação neutra |

Cada status tem uma superfície de fundo: a mesma cor com alfa `1f` (por exemplo `--critico-sup: #ef4b5a1f`).
Tema claro: `--bg #f6f7f9`, `--sup-1 #ffffff`, `--sup-2 #eef0f3`, `--borda #dde1e7`, `--txt-1 #141a22`, `--txt-2 #4a5462`, `--txt-3 #6b7480`. A marca é a mesma.

### Tipografia (Inter, tabular-nums nos números)
| Token | Tamanho/linha | Peso | Uso |
|---|---|---|---|
| `--t-kpi` | 28/32 | 700 | número de KPI |
| `--t-h1` | 20/28 | 700 | título da tela |
| `--t-h2` | 16/24 | 600 | título de card |
| `--t-corpo` | 14/20 | 400 | texto, tabela |
| `--t-legenda` | 12/16 | 500 | rótulos, carimbos |

No celular (<600px), `--t-kpi` cai para 24px. Nunca abaixo de 12px.

### Espaço, raio e sombra
- Espaçamento base 4: `--e1 4` · `--e2 8` · `--e3 12` · `--e4 16` · `--e5 24` · `--e6 32`. Padding de card = 16 (celular) / 20 (desktop); gap do grid = 12/16.
- Raio: `--r-p 6` (chip, input) · `--r-m 10` (card, botão) · `--r-g 16` (modal, folha inferior) · `--r-pill 999` (badge).
- Sombra: só `--sombra: 0 1px 2px #0006`. No escuro, a elevação vem da cor da superfície, não da sombra.

### Componentes
- **Card:** fundo `--sup-1`, borda 1px `--borda`, raio `--r-m`. Cabeçalho com ícone 20px, título `--t-h2` e carimbo de fonte/hora à direita (`--t-legenda`, `--txt-3`). Status como faixa de 3px no topo (não na lateral) na cor do status.
- **KPI:** rótulo (legenda) → valor (`--t-kpi`) → delta/meta em badge → barra de progresso de 6px (trilho `--sup-2`, preenchimento na cor do status) → até 2 linhas de apoio. Sem dado = "sem dado" em `--txt-3`, nunca zero.
- **Alerta:** superfície do status, borda esquerda de 3px, ícone + palavra de status + texto + ação ("Ver"). O banner do topo do Início usa este componente, não um bloco vermelho cheio.
- **Badge:** pill com `--t-legenda` e fundo de superfície do status.
- **Tabela:** cabeçalho `--sup-2` fixo, linhas de 44px, números alinhados à direita e tabulares, zebra desligada (divisória `--borda`). Pessoa sempre "436 - Nome", com o código em `--txt-2`. No celular, vira lista de cards (nome + 2 números) em vez de rolagem horizontal.
- **Botão:** Primário (`--marca`, texto branco), Secundário (borda `--borda`, texto `--txt-1`), Fantasma (só texto). Altura de 40px (44px no toque), raio `--r-m`, um único primário por tela.
- **Abas/menu:** desktop = barra superior com os 4 grupos e dropdown, aba ativa com sublinhado de 2px `--marca` + texto `--txt-1`. Celular = barra inferior fixa (Início, JOTA, Equipe, Alertas, Mais) com ícone + rótulo de 11px e área de toque de 48px. Abas internas de cada tela = "segmented control" com fundo `--sup-2` e ativo `--sup-1`.
- **Estado vazio/erro:** figurinha do JOTA de 96px + uma frase + ação.

## 4. As 3 primeiras ações

1. **Criar `public/jota-ds.css`** com os tokens e componentes acima e trocar o `:root` de cada tela pelas variáveis dele. Quase todas já usam `var(--bg)`, então a troca é barata. Começar pela casca (centraljota.html) e pelo contatos.html, para unificar o tema escuro.
2. **Refazer a casca:** vermelho da marca no logo e na aba ativa, menu em 4 grupos e barra inferior no celular. O Início passa a usar o componente KPI com barra de meta e o grid sem buracos.
3. **Trocar emojis por ícones SVG e colocar o JOTA** no login, nos estados vazios e em "meta batida". Em seguida, fazer uma passada tela a tela (régua em `docs/CENTRAL_JOTA_REFORMULACAO.md`), conferindo: zero hex solto, uma fonte, raios do token.
