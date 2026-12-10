# qa_B — Acessibilidade (WCAG 2.2 AA) e QA visual

Método: li as variáveis de cor e as regras de CSS de todas as 14 abas e calculei as razões de contraste com a fórmula de luminância relativa da WCAG (script em `scratchpad/revisao/qa_B/c.js`). Mínimos: 4,5:1 para texto normal, 3:1 para texto grande (≥ 24 px, ou ≥ 18,7 px em negrito) e para componentes de interface. Para uso sob sol e por quem tem vista cansada, o alvo prático é **7:1**.

## 1. Nota: 5/10
O tema escuro básico é bom: o texto principal fica entre 9 e 15:1 e o "muted" da maioria das telas escuras passa de 5,7:1. As falhas aparecem nos temas claros (contatos, divergências, mix, meu-jota), em selos verdes e vermelhos com texto branco e em textos de 10 a 12 px. Além disso, nenhuma tela tem `:focus-visible`, várias zeram o `outline`, os cartões do Início são `div` clicáveis sem acesso por teclado, e o estado verde/amarelo/vermelho dos cartões aparece só como cor de borda.

## 2. Os 10 problemas mais graves

1. **Cartões do Início não funcionam por teclado nem por leitor de tela.** Em `centraljota.html:122`, o cartão é `<div class="c" onclick=...>`. **Correção:** trocar por `<button class="c" type="button">` (ou `role="button" tabindex="0"` com tratamento de Enter e Espaço) e colocar `aria-label="Vendas: atenção, 2 alertas"`.
2. **Estado do cartão passado só pela cor.** Em `centraljota.html:24-25`, só a borda esquerda é verde, amarela ou vermelha (#22c55e, #f59e0b ou #ef4444 sobre #1e293b). Daltônicos (cerca de 8% dos homens) não distinguem a borda verde da vermelha. **Correção:** colocar no título uma etiqueta em texto e ícone ("✔ OK", "▲ Atenção", "✖ Ação agora") e engrossar a borda para 8 px.
3. **O foco de teclado some.** `outline:none` aparece em `contatos.html:162, 459, 512, 1025`, `gestao-equipe.html:260, 274, 478` e `mix.html:84`, e nenhuma tela tem `:focus-visible` (critérios 2.4.7 e 2.4.11). **Correção (global):** `:focus-visible{outline:3px solid #fcd34d;outline-offset:2px}`. O amarelo #fcd34d dá 12,6:1 sobre #0f172a e funciona sobre qualquer fundo escuro. Nos temas claros, usar #1d4ed8 (6,7:1 sobre #fff).
4. **contatos.html, tema claro.** `--txt-dim:#8a929c` sobre #fff dá **3,15:1** (falha). **Correção:** #5c6470 (**5,98:1**). No tema escuro, `--txt-dim:#7b818c` sobre o card #1b1d22 dá 4,30:1 (falha por pouco). **Correção:** #9aa3ad (**6,60:1**).
5. **divergencias.html.** No claro, `--mut:#8b97b3` sobre #fff dá **2,93:1**; `--ok:#0f9f6e` dá 3,38:1; `--aviso:#b7791f` dá 3,64:1; `--ruim:#d64545` dá 4,38:1. Todos falham para texto. **Correções:** mut #5c6470 (5,98), ok #047857 (5,48), aviso #9a5b13 (5,41), ruim #c03030 (5,67). No escuro, `--mut:#5d6985` sobre #151d33 dá **3,05:1**. **Correção:** #a3b5d6 (cerca de 8,5:1).
6. **mix.html.** No claro, `--mut:#8aa0c2` sobre #fff dá **2,66:1**. **Correção:** #5c6470 (5,98). No escuro, `--mut:#5b6f8f` sobre #0d1b30 dá **3,38:1**. **Correção:** #94a3b8 (**6,73:1**). O `select` do mês (linha 84) não tem rótulo nem foco: falta `aria-label="Mês"` e o outline.
7. **meu-jota.html.** No escuro, `--sub:#6b7280` sobre #141a22 dá **3,62:1**. **Correção:** #9aa3ad (cerca de 6,9:1). No claro, `--sub:#94a3b8` sobre #fff dá **2,56:1**. **Correção:** #6b7280 (**4,83:1**) ou, sob sol, #5c6470 (5,98).
8. **Texto branco sobre verde nos botões e selos.** Em `centraljota.html:48`, o botão WhatsApp (`.wa`, #fff sobre #16a34a) dá **3,30:1**. O subtítulo do botão "Converse comigo" (`#convBtn small`, #064e3b sobre o degradê) cai para **2,95:1** no fim do degradê (#16a34a). **Correções:** fundo do `.wa` em #15803d (**5,02:1**); degradê do botão de #22c55e para #22c55e, sem ficar mais escuro, mantendo o texto #052e16 (cerca de 9:1), ou subtítulo em #052e16.
9. **Fontes pequenas demais para vista cansada e celular.** contatos.html tem 34 ocorrências de 11 px e 40 de 12 px. gestao-equipe.html tem 24 ocorrências entre 9 e 11 px, incluindo os selos REPRESENTANTE e PROMOTOR com 10 px em branco (linhas 358, 371, 1270 e 1271). mix tem 15. As barras do monitoria.html (linha 281) usam 10 px. O `small` dos cartões do Início (`centraljota.html:26`) tem 11 px. **Correção:** piso de **13 px** para qualquer texto e de **15 a 16 px** para o corpo no celular. Selos com pelo menos 12 px e em negrito.
10. **O zoom está bloqueado.** Em `mobile.html:5` (e em passaporte-jota.html), `maximum-scale=1.0, user-scalable=no` impede a pinça, o que fere o critério 1.4.4 e atinge justamente quem tem vista cansada. **Correção:** `content="width=device-width, initial-scale=1"`. Esse ajuste não depende de nenhuma tela da Central.

Itens menores:
- Os vermelhos de texto sobre os cards escuros ficam no limite: `--v:#e5484d` sobre #121b2e (estudo, cerebro, justificativas e estudo-vendedores) dá 4,39:1 e falha. Usar #f87171 (**6,21:1**).
- O `--muted` de saude.html (#7f93b2 sobre #0b1626) dá 5,81:1. Passa, mas é fraco sob sol; usar #a5b4d4 (**8,71:1**).
- Os botões só com símbolo ("✕ Fechar" e "↻ Atualizar") já trazem texto, o que está correto. Os emojis 🟢 🔴 🟠 sempre vêm acompanhados de palavra (bom), mas o leitor de tela lê "círculo verde"; envolver em `<span aria-hidden="true">`.
- Os campos de login e de busca usam só placeholder. Faltam `<label>` ou `aria-label` (apenas gestao-equipe e mix têm algum).

## 3. Padrão proposto (todas as telas)
- **Tokens únicos** num `tema.css` comum, com contraste já conferido:
  - Escuro: fundo #0f172a, card #1e293b, texto #e2e8f0 (13,4:1 sobre o fundo; 11,6:1 sobre o card), texto secundário #cbd5e1 (9,85:1 sobre o card), mínimo #94a3b8 (5,71:1 sobre o card; nada mais apagado que isso), ok #4ade80, alerta #fcd34d, erro #f87171.
  - Claro: texto #16191d, secundário #5c6470 (5,98), ok #047857, alerta #9a5b13, erro #c03030, link #1d4ed8.
  - Marca: branco sobre o vermelho #c8102e dá 5,88:1, aprovado para botões.
- **Nunca só cor:** todo estado verde, amarelo ou vermelho leva palavra e ícone de forma distinta (✔ ▲ ✖).
- **Tipografia:** corpo com 16 px no celular e 14 px no desktop, piso de 13 px, números grandes em pelo menos 22 px e negrito, `line-height` de 1,4.
- **Alvos de toque** com pelo menos 44×44 px (as abas `.t`, com `padding:6px 10px`, ficam em cerca de 32 px de altura).
- **Foco** visível e global, sem `outline:none` sem um substituto.
- **Interativo = `button` ou `a`**, nunca `div onclick`. Todo campo com rótulo.
- **Sol:** texto principal ≥ 7:1 e informação crítica nunca nos tons "mut" ou "dim".
- **Zoom** sempre liberado. Respeitar `prefers-reduced-motion`.

## 4. As 3 primeiras ações
1. Criar o `tema.css` com os tokens acima e o `:focus-visible` global, incluí-lo nas 14 abas e trocar as variáveis reprovadas (itens 4 a 8). É troca de hex, com baixo risco.
2. No Início (`centraljota.html`), transformar os cartões em `<button>` com etiqueta de estado em texto e corrigir o botão `.wa` e o degradê do "Converse comigo".
3. Subir o piso de fonte para 13 px (e os selos para 12 px em negrito) em contatos, gestao-equipe, mix e monitoria, e retirar o `user-scalable=no`.
