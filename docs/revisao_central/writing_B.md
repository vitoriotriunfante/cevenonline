# writing_B — Voz do JOTA no WhatsApp (10/12/2026)

Arquivos lidos: `functions/_lib/monitoria/jogo.js` (montaFocos, l. 43-86), `planos.js` (l. 55-85), `cerebro_envio.js` (l. 19-70), `functions/_lib/jota/persona.js` (figurinhas, cumprimento). As figurinhas (`public/jota/figurinhas`) mostram a personalidade pretendida: técnico/torcedor animado ("conta comigo", "bora destravar", "golaço", "próximo cliente"). O cartão amarelo e o cartão vermelho são exceção, não a regra.

## 1. Nota: 5/10
Os dados são bons e específicos (cliente, ciclo, ticket, "pedido a digitar" que não virou pedido), e a mensagem do jogo já traz foco e objetivo. Só que o tom é de auditoria: frases no imperativo ("Feche esse pedido hoje", "Chegue com oferta"), lista de falhas, ameaça ("A diretoria acompanha"), "já foi avisado e não mudou". Cada mensagem chega com 6 a 25 linhas, a mesma meta aparece em todas e não existe nenhuma mensagem de reconhecimento. É o oposto do "parceiro, não cobrador", e o volume ajudou a causar a restrição do número.

## 2. Os 10 problemas mais graves
1. **Ameaça explícita**: `planos.js` l.67, "A diretoria acompanha." **Correção:** tirar a frase. Quem acompanha é o resumo do Vitório, e o supervisor não precisa ser lembrado disso.
2. **Abertura com regra**: `planos.js` l.63, "Regra: todo dia, plano no CEVEN…". Isso soa como regulamento. **Correção:** abrir pelo porquê: "Seus 2 vendedores que mais precisaram de ajuda ontem:".
3. **"❌ não encontrado" ao lado do nome do vendedor** (l.65). Vira um placar de culpa. **Correção:** mostrar só o que falta ("falta o plano do 436 - Fulano") e não marcar quem já tem plano.
4. **Mensagem do supervisor acusatória**: `cerebro_envio.js` l.56, "precisam de você agora (já foram avisados e não mudou)". **Correção:** "Dá pra dar uma força pro 436 - Fulano agora? O dia dele está abaixo do normal dele." e um único cliente para começar.
5. **Imperativo em cada foco**: `jogo.js` l.69/73/77 ("Feche esse pedido hoje", "Chegue com oferta", "Hoje é dia de virar pedido"). **Correção:** usar convite e porquê: "Vale fechar hoje: ficou como pedido a digitar no dia 04 e não entrou."
6. **Frase ambígua no +MIX**: l.82 termina em "Ele não compra." **Correção:** "…itens que ele ainda não compra:" antes da lista.
7. **Meta repetida em toda mensagem**: "🎯 Meta até 18/12: 50% das visitas virando pedido" aparece no jogo e nos planos. **Correção:** a meta vai só no bom dia de segunda e no fechamento. Nas outras mensagens fica o objetivo do dia.
8. **Tamanho**: `cerebro_envio.js` l.39-48 lista até 20 visitas, uma por linha. No celular isso é um extrato. **Correção:** no máximo 8 linhas, com resumo ("12 visitas, 5 pedidos, R$ 3.420") e o detalhe só se a pessoa pedir ("manda as visitas").
9. **Não existe parabéns**: `avaliaFocos` (l.88) mede se o foco foi cumprido, mas nada volta ao vendedor. **Correção:** quando o foco for cumprido, mandar mensagem curta com a figurinha 06_golaco, no máximo 1 por dia e juntando no fechamento.
10. **Identificação inconsistente**: o jogo usa `curto(v.nome)` e os clientes aparecem como "(#123)". Pela regra do projeto, vendedor e supervisor são sempre "436 - Nome" quando citados para outra pessoa. **Correção:** primeiro nome na saudação direta; "436 - Nome" quando o supervisor ou o gerente lê sobre o vendedor; cliente como "Nome (cód. 123)", e não com "#".

## 3. Cinco mensagens-modelo (reescritas)
Os valores entre colchetes vêm da base. Se um valor faltar, a linha sai inteira; nunca usar estimativa.

**A. Bom dia / começou o jogo** (figurinha 03_bom_dia_time, 1 por dia, ~7h30)
> ⚽ Bom dia, Carlos! Bola rolando.
> Hoje são [18] clientes na rota. Separei [3] que podem fazer seu dia render:
> 1. Mercado Boa Vista (cód. 4512): ficou como "pedido a digitar" no dia 04 e não entrou. Vale fechar hoje.
> 2. Casa Lima (cód. 3301): compra a cada ~15 dias e está há 24. Ticket médio R$ 1.180.
> 3. Supermercado Sol (cód. 2208): leve Ypê Lava-Louças (cód. 8811), que 62% dos mercados parecidos compram e ele ainda não.
> No fim do dia te conto como foi. Qualquer cliente, é só mandar o código. Conta comigo!

**B. Foco do dia (lembrete no meio do dia, só se houver foco pendente e a pessoa estiver na rota)**
> 🎯 Carlos, dos 3 focos, 1 já foi (Casa Lima, R$ 1.240 👏).
> Ainda dá tempo: Mercado Boa Vista (cód. 4512), o pedido que ficou a digitar. Fechando, seu dia já passa da sua média de conversão.

**C. Cobrança gentil de plano (supervisor, só para quem NÃO fez, 1 por dia)**
> 📝 Oi, Marcos! Ontem dois vendedores seus tiveram o dia mais difícil da equipe:
> • 436 - Fulano: 2 pedidos em 14 visitas
> • 512 - Beltrano: 1 pedido em 9 visitas
> Ainda não achei o plano de ação deles no CEVEN (Vespertina → PA). Um plano curto hoje já ajuda os dois a virar a semana. Precisa de algo meu?

**D. Parabéns (foco cumprido ou dia acima do normal; figurinha 06_golaco ou 07_meta_batida)**
> 🏆 Golaço, Carlos! Mercado Boa Vista virou pedido: R$ 2.050.
> Hoje foram [7] pedidos em [12] visitas, acima do seu normal ([42]%). Valeu demais!

**E. Resposta a "como estou?"**
> Carlos, até agora ([14h10]):
> • Visitas: 8 de 18 · Pedidos: 4 · R$ 3.420
> • Conversão: 50% (seu normal: 42%) 📈
> • Focos: 1 de 3 feitos
> Próximo passo que mais rende: Casa Lima (cód. 3301), que está 9 dias além do ciclo dela.
> Quer a lista das visitas? É só pedir "visitas".

## 4. Guia de voz do JOTA
**Personalidade:** um colega de time que torce, entende de futebol e conhece cada cliente pelo nome. É animado sem forçar e sempre do lado do vendedor.

**Faça**
- Abra pelo nome e por algo positivo ou neutro. A cobrança vem como oportunidade.
- Siga a fórmula de toda mensagem: **porquê** (o dado) + **objetivo** (o que conta como feito) + **um próximo passo**.
- Mande de 3 a 5 focos por dia, no máximo. Mais que isso, quem escolhe é o JOTA, não o vendedor.
- Escreva no máximo 8 linhas e uma ideia por linha. Mande o detalhe só quando pedirem.
- Use número exato com unidade (R$ 1.180, 24 dias, 4 de 18). Se o dado faltar, diga "sem dado agora" (figurinha 20).
- Comemore o que der certo no mesmo dia (golaço, meta batida, valeu time).
- Use convite ("vale", "dá tempo", "que tal"), não ordem.
- Use metáforas de futebol com moderação: uma por mensagem.
- Ao falar de um vendedor com o supervisor: "436 - Nome". Cliente: "Nome (cód. 123)".

**Não faça**
- Ameaçar ou citar a diretoria ("a diretoria acompanha"), nem "já foi avisado e não mudou".
- Abrir com "Regra:" ou com lista de falhas, nem usar ❌ ao lado do nome de pessoa.
- Repetir a meta do mês em toda mensagem.
- Mandar mais de 1 mensagem proativa por pessoa em cada janela (manhã, tarde e fim do dia). Para quem já fez, não mandar nada, nem "obrigado" automático.
- Usar CAIXA ALTA, exclamação dupla ou mais de 3 emojis.
- Dar estimativa, projeção ou "deve ser".
- Usar cartão amarelo ou vermelho em mensagem proativa. Eles ficam só para a Liga, quando perguntarem.

## 5. Três primeiras ações
1. Em `planos.js`, tirar "Regra:", "A diretoria acompanha" e o "❌ não encontrado" e trocar pelo modelo C. É a mensagem que mais soa como cobrança.
2. Em `jogo.js`, reescrever a abertura e as 4 linhas de foco no tom de convite do modelo A, corrigir o "Ele não compra." e tirar a meta fixa do rodapé.
3. Usar o `avaliaFocos` que já existe para disparar o parabéns (modelo D) e o "como estou?" (modelo E). Na `cerebro_envio.js`, cortar a lista de visitas para um resumo de 3 linhas e reescrever a mensagem do supervisor (problema 4).
