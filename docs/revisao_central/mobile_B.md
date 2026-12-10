# mobile_B — Responsividade e toque (revisão 10/12/2026)

Método: as 14 telas foram copiadas para o rascunho e fotografadas em Chrome headless (iframe de 360/390/768 px), com a medição feita por leitura do CSS/HTML. **Limite:** sem /api e com login, as fotos só mostram a casca e as telas de senha. O que vem abaixo sobre tabelas e listas sai do código, não da tela com dados.

Varredura (linhas | @media | :hover | fontes de 9–13 px | tabelas):
contatos 3127|2|20|96|4 · gestao-equipe 1852|**0**|8|57|2 · mix 1185|5|0|20|24 · monitoria 351|**0**|2|16|1 · saude 177|2|0|11|2 · cerebro 122|**0**|0|6|0 · estudo-vendedores 236|1|2|3|12 · centraljota 253|2|1|5|0. As 14 têm `meta viewport`.

## 1. Nota: 4/10
A casca (`centraljota.html`) já está pronta para o celular: tem menu ☰, `font-size:16px` nos campos (o iOS não dá zoom) e coluna única abaixo do ponto de corte. As telas internas não. São 3 sem nenhum `@media`, há 217 ocorrências de fonte < 14 px, alvos de toque de 28–34 px, `min-width` fixo em campos e colunas, alturas `100vh` que o teclado e a barra do navegador cortam, e 34 `:hover` sem equivalente de toque.

## 2. Os 10 problemas mais graves

1. **`100vh` dentro dos iframes e na casca** (centraljota.html:10, contatos.html:132, 486, 1128–1131). No celular, `100vh` inclui a barra do navegador. Quando o teclado abre, a caixa da conversa e o rodapé saem da tela. **Correção:** `body{height:100dvh}`, `.inbox-container{height:calc(100dvh - 96px)}`, `iframe[data-src]{height:calc(100dvh - 150px)}`, com o fallback `100vh` antes.
2. **Gestão de Equipe sem nenhum `@media`** (gestao-equipe.html). A foto de 360 px mostra o campo "Seu nome" cortado em ~200 px dentro do cartão de 280 px (`min-width:280px`, linha 256). A tabela de divergências tem `min-width:220px` + `150px` (linhas 1169–1170). **Correção:** `.login-card{min-width:0;width:min(100%,420px)}`, `.login-card input,.login-card select{width:100%}` e a tabela embrulhada em `.tabela-rolagem` (base abaixo) ou virando cartões em < 600 px.
3. **Fontes de 9–10 px** em horários e papéis da conversa (contatos.html:1505, 1510, 1514, 1527), badges (258, 301, 577) e gestao-equipe.html:358. Não dá para ler ao sol, na rua. **Correção:** mínimo de 12 px para metadado e 14 px para texto; trocar `font-size:9px/10px` por `var(--fs-meta)` (12 px).
4. **Campos de 11–13 px** (gestao-equipe.html:1134 `font-size:13px`, 1342 `font-size:11px`): no iOS, abrir o teclado nesses campos dá zoom na página. **Correção:** `input,select,textarea{font-size:16px}` globalmente na base.
5. **Alvos de toque pequenos**: avatares e botões de 32–34 px (contatos.html:77, 1524, 1887), `padding:5px 8px` nos campos (1134, 1342) e as abas de contatos ("📊 Conversas 0 Sugestões 0") com ~40 px. **Correção:** `button,.tab-btn,a.btn,[onclick]{min-height:44px;min-width:44px}` e `.avatar{width:40px;height:40px}` dentro de uma área clicável de 44 px.
6. **`min-width` fixo em campos de busca** (contatos.html:916 `220px`, 1139 `280px`). A 360 px, com a margem, o campo empurra o cabeçalho e cria rolagem lateral. **Correção:** `#cad-busca,#fig-busca{min-width:0;width:100%;flex:1 1 200px}`.
7. **+MIX com 24 tabelas e `minmax(420px,1fr)`** (mix.html:40). Abaixo de 820 px a segunda coluna força 420 px e a tela rola de lado. **Correção:** `@media(max-width:820px){.compGrid{grid-template-columns:1fr}}`, além de `.tabela-rolagem` com a 1ª coluna presa (`position:sticky;left:0`).
8. **Estudo de Vendedores: blocos com `min-width:260px` inline** (estudo-vendedores.html:128, 131). Lado a lado, somam 520 px e estouram em 390 px. **Correção:** trocar por `flex:1 1 260px;min-width:0` e o contêiner por `flex-wrap:wrap`.
9. **Informação só no `:hover`/`title=`**: são 32 `title=` em contatos.html e 20 `:hover`, e no toque o detalhe some. **Correção:** o que importa vai para o texto visível ou para um `<details><summary>`. O efeito de hover fica só em `@media(hover:hover)`, e o estado de toque passa para `:active` e `:focus-visible`.
10. **MONITOR.IA e Cérebro sem `@media`** (monitoria.html, cerebro.html), com 16 fontes < 14 px no MONITOR.IA e uma tabela sem rolagem própria. **Correção:** importar a base. Em < 600 px, `.tabela-cartao` empilha cada linha como cartão (`td::before{content:attr(data-rotulo)}`).

Além disso: modais com `position:fixed` (contatos, gestao-equipe, mix, monitoria, divergencias) precisam de `max-height:90dvh;overflow:auto` e de `padding-bottom:env(safe-area-inset-bottom)`. Hoje a ficha alta não cabe a 360×640.

## 3. Proposta: folha base única `public/css/base-mobile.css`
Todas as telas importam a folha com `<link rel="stylesheet" href="/css/base-mobile.css">` antes do CSS próprio.

```css
:root{--fs-meta:12px;--fs-txt:14px;--fs-titulo:18px;--toque:44px;--gap:12px;--marca:#c8102e}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;font-size:var(--fs-txt);line-height:1.45;overflow-x:hidden;
  padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
img,svg,video,iframe{max-width:100%}
/* campos: 16px evita zoom no iOS; 100% de largura no celular */
input,select,textarea{font-size:16px;min-height:var(--toque);padding:10px 12px;max-width:100%;min-width:0}
textarea{scroll-margin-bottom:120px}
input:focus,textarea:focus,select:focus{scroll-margin-block:80px}
/* alvos de toque */
button,.btn,.tab-btn,a.btn,[role=button],summary{min-height:var(--toque);min-width:var(--toque);
  padding:10px 14px;touch-action:manipulation}
/* leitura mínima */
small,.meta,.tag,.badge{font-size:var(--fs-meta)}
/* tabelas: rolagem própria, nunca a página */
.tabela-rolagem{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}
.tabela-rolagem table{border-collapse:collapse;min-width:100%}
.tabela-rolagem th:first-child,.tabela-rolagem td:first-child{position:sticky;left:0;background:inherit;z-index:1}
td,th{padding:10px 8px;font-size:var(--fs-txt)}
/* fichas/modais */
.modal,.ficha,[role=dialog]{max-width:min(96vw,640px);max-height:90dvh;overflow:auto;overscroll-behavior:contain}
/* hover só onde existe mouse */
@media (hover:none){[title]{text-decoration:none}}
@media (hover:hover){.hover-real:hover{filter:brightness(1.1)}}
:focus-visible{outline:3px solid var(--marca);outline-offset:2px}
/* grids e flex que não estouram */
.grade{display:grid;gap:var(--gap);grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.linha{display:flex;flex-wrap:wrap;gap:var(--gap)}.linha>*{min-width:0;flex:1 1 220px}
/* celular */
@media (max-width:600px){
  .tabela-cartao thead{display:none}
  .tabela-cartao tr{display:block;border-bottom:1px solid #334155;padding:8px 0}
  .tabela-cartao td{display:flex;justify-content:space-between;gap:8px;border:0}
  .tabela-cartao td::before{content:attr(data-rotulo);color:#94a3b8;font-size:var(--fs-meta)}
  .esconde-celular{display:none!important}
  .modal,.ficha,[role=dialog]{max-width:100vw;max-height:100dvh;border-radius:0;inset:0}
}
/* tablet */
@media (min-width:601px) and (max-width:1024px){.grade{grid-template-columns:repeat(2,1fr)}}
```

Regras para todas as telas:
- nada de `min-width` fixo > 200 px em campo ou coluna; usar `min()` / `flex-basis`;
- nenhum `font-size` < 12 px;
- todo `<table>` dentro de `.tabela-rolagem` ou com `.tabela-cartao` + `data-rotulo`;
- `100dvh` no lugar de `100vh`;
- todo `title=` com informação ganha um equivalente visível;
- teste nas larguras 360/390/430/768 antes de publicar, com a regra "rolagem lateral do `body` = 0" (`document.documentElement.scrollWidth <= innerWidth`) no `testes/rodar_testes.mjs`.

## 4. As 3 primeiras ações
1. Criar `public/css/base-mobile.css` e importá-la nas 14 telas. Isso resolve de uma vez os problemas 3, 4, 5 e parte do 9.
2. Trocar `100vh` por `100dvh` e tirar os `min-width` fixos (centraljota, contatos, gestao-equipe, mix, estudo-vendedores): problemas 1, 2, 6, 7 e 8.
3. Converter as tabelas de Gestão de Equipe, MONITOR.IA e +MIX em `.tabela-cartao` abaixo de 600 px, e acrescentar o teste automático de rolagem lateral com dados de exemplo nas 4 larguras.
