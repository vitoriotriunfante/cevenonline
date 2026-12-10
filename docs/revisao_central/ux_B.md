# Parecer ux_B — Fluxos e Interação (Central JOTA, 10/12/2026)

Revisão feita só pela leitura do código: `public/centraljota.html`, `estudo-vendedores.html`, `justificativas.html`, além de buscas em `contatos.html` e `gestao-equipe.html`. Não editei nada do projeto.

## 1. Nota: 5,5 / 10
O caminho principal existe e é curto: uma senha, o Início em cards ordenados por cor, a ficha com plano de ação e o "Converse comigo" com Copiar e WhatsApp. A regra do "sem dado" é respeitada nos cards. Os problemas estão em três pontos:
- **Contexto:** o botão Voltar não funciona, os filtros somem quando a tela se atualiza e o card não leva até a causa.
- **Estados:** falta tratar erro de rede (a tela fica em "Carregando…" para sempre).
- **Conversa:** o seletor de "quem pergunta" está escondido e a trava de segurança nunca dispara. As heurísticas de Nielsen mais violadas são a 1 (visibilidade do estado), a 3 (controle e liberdade), a 5 (prevenção de erro) e a 6 (reconhecer em vez de lembrar).

## 2. Os 10 problemas mais graves

1. **O "Converse comigo" não deixa escolher quem pergunta e a trava não funciona.** Arquivo `centraljota.html`, l.210 e l.217 e l.240.
   - `#cvQuem` nasce com `hidden` e nada o mostra.
   - `cv.quem` começa como o objeto `{nome:'você', papel:'diretoria'}`, por isso `if (!cv.quem)` nunca é verdadeiro.
   - Resultado: o JOTA sempre responde com a visão da diretoria, sem celular. Quando a resposta vai por WhatsApp, a pessoa recebe números que não são os dela (Heurística 5).
   - **Correção:** mostrar `#cvQuem` sempre, como um "chip" no topo ("Respondendo como: Diretoria ▾"). Começar com `cv.quem = null` e só liberar o Enviar depois da escolha, ou com uma escolha explícita de "Eu (Diretoria)".

2. **O botão Voltar (do celular e do PWA) fecha o app.** Arquivo `centraljota.html`, l.76 e l.79; `estudo-vendedores.html`, l.112 e l.117.
   - Toda navegação usa `history.replaceState`. Quem abre a ficha de um vendedor e aperta Voltar sai da Central (Heurística 3).
   - **Correção:** usar `pushState` ao trocar de aba e ao abrir a ficha, e tratar `popstate` para chamar `mostrar()` ou `fechaFicha()`. Dentro do iframe, avisar a casca com `postMessage`.

3. **A atualização de 2 min apaga filtros e texto que ainda não foi gravado.** Arquivo `centraljota.html`, l.90–95.
   - O `location.reload()` do iframe zera mês, filial, supervisor, busca e preset (`estudo-vendedores.html`, l.75–80) e também nível, dias e motivo (`justificativas.html`, l.57–67). Só o `#FIL-RCA` sobrevive.
   - A proteção depende de `dataset.sujo`, mas **nenhuma tela marca `data-sujo`** (busquei: só aparece na casca). Exemplo: um plano escrito em `#pTxt` some se o usuário tocar no seletor de prazo e esperar 90 s.
   - **Correção:** (a) cada tela guarda os filtros em `location.hash` ou `URLSearchParams` (ex.: `#f=TPH&sup=12&p=piores5`) e os restaura na carga; (b) as telas expõem `window.recarregar()`, que busca os dados de novo sem recarregar a página, e a casca passa a chamar essa função; (c) marcar `data-sujo` no `input` de qualquer textarea ou formulário.

4. **Não há estado de erro nem de "sem conexão".**
   - `api()` faz `.then(r=>r.json())` sem `catch` (`estudo-vendedores.html`, l.64; `justificativas.html`, l.53). Com 4G ruim, a tela fica em "Carregando…" para sempre. Uma resposta 500 que venha em HTML quebra o `json()`.
   - Qualquer `erro` vira "Entre pela Central JOTA (senha…)", mesmo quando o problema é do servidor.
   - O login (`entrar`, l.103) estoura sem mensagem se a rede cair.
   - **Correção:** um `api()` padrão com `try/catch` e tempo limite (`AbortController`, 15 s), que devolve `{erro, tipo:'rede'|'auth'|'servidor'}`. Cada tipo ganha uma mensagem diferente e um botão "Tentar de novo".

5. **O alerta não leva até a causa.** Arquivo `centraljota.html`, l.123–190.
   - Os cards de Vendas, Fontes, Champions e TVs abrem todos a aba `sala`, no topo. O alerta "Tendência em 82% da meta" ou "Fora: TPH/VAGNER" não leva à filial nem ao item.
   - "Planos: 3 com prazo vencido" abre a lista de vendedores, não o monitor de planos.
   - **Correção:** cada alerta vira um link próprio com destino: `mostrar('estudovend', '#planos?st=vencido')`, `mostrar('sala', '#tvs')`. O iframe lê o hash e rola até o bloco ou filtra.

6. **Clicar num card não atualiza o menu do celular, e o card não é acessível por teclado.** Arquivo `centraljota.html`, l.122.
   - O `onclick="mostrar(...)"` não chama `marcaMenu()`, então o botão continua mostrando "☰ Início" com outra aba aberta. O usuário perde a referência de onde está.
   - O card é uma `<div>` sem `role`, sem `tabindex` e sem foco visível.
   - **Correção:** juntar as duas funções em `ir(id)`, que chama `mostrar` e `marcaMenu`, e trocar a `<div>` do card por `<button>` ou `<a href="#id">`.

7. **A atualização é invisível e o ritmo não é o mesmo nas telas.**
   - O Início se atualiza a cada 60 s (l.197) e as abas a cada 120 s.
   - O comentário da l.84 promete "mostra a hora da última atualização", mas nenhum código das abas faz isso. A tela pisca sem aviso e o scroll volta ao topo (Heurística 1).
   - **Correção:** uma faixa fixa na casca com "atualizado 14:32 · ⟳" (o toque atualiza na hora). O ritmo fica em 2 min para todos e a posição do scroll é guardada e restaurada.

8. **Ações do plano sem confirmação útil e com retorno ruim.** Arquivo `estudo-vendedores.html`, l.215–216.
   - O retorno vem por `alert()` e `prompt()`, que no PWA do Android aparecem como caixas feias e sem contexto.
   - "Fechar plano" não confere se a gravação deu certo (o resultado de `await api` é ignorado) e não tem desfazer.
   - A confirmação de envio diz "supervisor e gerente", mas não mostra os nomes nem o texto que vai sair.
   - **Correção:** usar um painel de confirmação próprio ("Vai para 12 - João (sup.) e Vagner (ger.) pelo JOTA: [prévia]") e um aviso curto ("toast") de sucesso ou erro. Ao fechar o plano, usar um campo de texto dentro do próprio card e checar o `r.ok`.

9. **O "Enviar no WhatsApp" não mostra para onde vai e a conversa se perde.** Arquivo `centraljota.html`, l.243–250.
   - Sem celular, o `wa.me/?text=` abre a escolha de contato sem avisar.
   - O `cv.ant` guarda só as perguntas, sem as respostas, então o JOTA perde o fio da conversa.
   - Fechar ou recarregar a página apaga tudo, e o Esc não fecha o painel.
   - O "⏳ pensando…" não tem tempo limite nem botão "tentar de novo".
   - **Correção:** o botão mostra o destino ("Enviar para 436 - João · (66) 9…"). Guardar pares pergunta/resposta no `sessionStorage`. Adicionar Esc, tempo limite de 60 s e "Reenviar".

10. **Login e saída.** Arquivo `centraljota.html`, l.52 e l.109–113.
    - O botão Entrar não mostra que está carregando e aceita dois envios seguidos.
    - Com a sessão salva, a tela de login aparece por um instante antes do `entrar()` automático.
    - Se a senha guardada foi trocada, o usuário vê o login sem nenhuma explicação.
    - Sair não pede confirmação, nem quando há texto digitado na conversa.
    - O texto da faixa usa a regex `/^S+s/` (l.193), que deveria ser `/^\S+\s/`, e por isso não tira o emoji dos nomes.
    - **Correção:** desabilitar o botão e mostrar "Entrando…". Esconder o `#login` enquanto a sessão salva é validada. Explicar "sua senha mudou, entre de novo". Pedir confirmação ao sair se houver conversa ou texto sujo. Corrigir a regex.

## 3. Proposta: regras de fluxo para todas as telas
1. **Todo estado mora na URL.** Aba, filtros, item aberto e bloco aberto ficam no hash. Recarregar ou atualizar a tela devolve exatamente a mesma vista. O Voltar desfaz o último passo (pushState).
2. **Quatro estados obrigatórios** em toda área que busca dados: carregando (esqueleto, não texto solto), vazio (explica e sugere a próxima ação), erro (diz o tipo e oferece "Tentar de novo") e ok (com "atualizado HH:MM · fonte").
3. **Atualizar sem recarregar a página:** cada tela expõe `recarregar()`. A casca chama a cada 2 min e nunca apaga texto digitado, filtro ou scroll.
4. **Alerta = link para a causa:** nenhum alerta sem destino. O destino abre já filtrado no item.
5. **Ação que sai da Central** (envio pelo JOTA ou WhatsApp) mostra o destinatário com "código - Nome" e uma prévia do texto, e pede confirmação. Ação local (gravar flag, fechar plano) não pede confirmação, mas dá um aviso de sucesso ou erro com "Desfazer" por 5 s.
6. **Sem `alert`, `confirm` ou `prompt` nativos.** Usar um único componente de painel e aviso, compartilhado por todas as telas.
7. **Uma só função de navegação na casca**, `ir(aba, hash)`, que atualiza o menu, o título e o histórico.

## 4. As 3 primeiras ações
1. **Corrigir o "Converse comigo"** (problema 1, mais a parte do destinatário do problema 9). É risco real de mandar números errados a um vendedor.
2. **Criar o `api()` padrão com os quatro estados e o `recarregar()` sem reload, guardando os filtros no hash** (problemas 3 e 4), começando por Vendedores e Justificativas. Isso resolve a "atualização que apaga meu filtro".
3. **Ligar o histórico e os links de alerta até a causa** (problemas 2, 5 e 6), para que o Voltar do celular funcione e o Início leve direto ao problema.
