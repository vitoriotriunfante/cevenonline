# Central JOTA — plano para virar o aplicativo profissional (11/12/2026)

Pedido do Vitório (11/12/2026): "juntar tudo que tem de contatos e equipe em uma aba apenas... dados das pessoas, contato, senhas, e-mail...
o que cada uma acessa... aparece na Champions ou não, número que fala conosco, PJ/CLT, oculto... login pelo telefone com DDD...
tem painéis que o Evandro não precisa ver, nem o Rudi... quero um plano para deixar a Central do JOTA um app nível NASA".

## Problema de hoje
- Três cadastros da mesma pessoa: Gestão de Equipe (`config_equipe_soberana`: filial, RCA, canal, supervisor, vínculo, mostra), Contatos do JOTA
  (`bot_contatos`: celular, papel, ativo) e quem entra na Central (uma senha só, a da diretoria).
- Telas dentro de telas: a aba Conversas abre a "Central do JOTA" antiga com o próprio cabeçalho, as próprias abas (Sugestões, Pessoas, Contatos)
  e o próprio Tema/Atualizar; a Equipe também tem cabeçalho e senha próprios.
- Todo mundo que entra vê tudo.

## Fase 1 — Pessoas: um cadastro, uma aba
- Aba **Pessoas** substitui Equipe + Contatos. Uma ficha por pessoa:
  nome, código (RCA) · filial/grupo · papel (vendedor, supervisor, gerente, diretoria) · supervisor e gerente · canal · CLT/PJ ·
  celular que fala com o JOTA · e-mail · aparece na Champions (SIM/NÃO) · oculto · ativo · perfil de acesso e telas liberadas ·
  último acesso.
- Vendedor/supervisor continua vindo da árvore do CEVEN (sincronização que já existe); o que é decisão nossa (mostra, vínculo, oculto,
  celular, acesso) é editado na ficha. Divergências com o CEVEN ficam dentro de Pessoas.
- Por baixo: `config_equipe_soberana` continua a fonte (regra de ouro: Gestão de Equipe é a fonte); `bot_contatos` e a nova tabela de acesso
  ligam pela pessoa. Nenhuma tela lê três lugares.

## Fase 2 — Entrar com o celular
- Login = celular com DDD + senha.
- Primeiro acesso e "esqueci a senha": a pessoa manda **SENHA** para o JOTA no WhatsApp e recebe um código de 6 dígitos (válido 10 min).
  Como é RESPOSTA a quem escreveu, passa pela trava do WhatsApp e não conta como mensagem automática. Com o código, cria a senha.
- Diretoria redefine a senha de qualquer pessoa pela ficha (gera uma senha provisória mostrada uma vez; a pessoa troca no primeiro acesso).
- Senha guardada só como hash (PBKDF2): nem o banco, nem o Claude, nem a diretoria conseguem ler. "Ver senha" não existe; existe "redefinir".
- Sessão de 30 dias no aparelho; 5 erros = 10 min bloqueado; registro de cada login (quem, quando, de onde).
- A senha atual da diretoria segue funcionando até todos migrarem.

## Fase 3 — Quem vê o quê
- Perfis: **Diretoria** (tudo) · **Gerente** (filial/grupo dele) · **Supervisor** (equipe dele) · **Vendedor** (só ele; fica para depois).
- Matriz telas × perfil editável em Pessoas, com exceção por pessoa (ex.: tirar Custos do Evandro e do Rudi).
- A regra vale no servidor (cada /api confere a sessão e o escopo), não só escondendo botão.
- Converse comigo responde como a pessoa logada.

## Fase 4 — Uma navegação só
- Cada tela, dentro da Central, sem cabeçalho/abas/tema/senha próprios. Conversas = só conversas e sugestões.
- Grupos: Início · Conversas · Pessoas · Vendas (Vendedores, Supervisores, Justificativas, +MIX) · Alertas · Dados (Saúde, Custos, Estudos).

## Fase 5 — Nível NASA
- Visual único (tema claro Triunfante dentro de todas as telas, tipografia e cores do design system).
- Aviso dentro do app (notificação do aplicativo) para o que hoje depende do WhatsApp automático.
- Registro de auditoria: quem viu/alterou o quê.
- APIs lentas e com erro (estudos, aprovações, funil) resolvidas; teste automático por perfil (gerente não abre tela de diretoria).
- Revisão dos especialistas a cada fase antes de liberar.

## Decisões do Vitório (11/12/2026)
- Central só para quem tem e-mail @triunfante.com.br: diretoria, gerentes e supervisores. Vendedor fica fora por enquanto. Começar pela diretoria.
- Primeiro acesso: celular corporativo + e-mail + senha digitada 2 vezes (com botão de ver). Vitório e Milena aprovam (os dois são master; a Milena não vê as mensagens do Vitório).
- Sem e-mail de confirmação e sem serviço de e-mail. Esqueci a senha: Vitório/Milena redefinem (senha provisória); código pelo WhatsApp fica para depois ("calma").
- Pré-cadastro (central_usuarios, 22 pessoas): diretoria e CEO + 15 gerentes. Roberto Otfinoski = 3º gerente da TCV (nova pasta, começa em janeiro).
  Fábio Machado = TBL, Fabio Colares = TPH. Anderson Hickmann entrou no lugar do Leandro Souza (TPA) e ficou com o celular dele.
  Analista do Diego (TBE) = Eduardo, mantém. Luis Otávio Pinho: falta o celular.

## Feito
- 11/12: login pessoal (functions/_lib/central_auth.js, /api/central-auth), tela de entrada com Primeiro acesso / Esqueci / Senha da Diretoria,
  painel 🔐 Acessos para Vitório e Milena (aprovar, bloquear, redefinir). A senha da Diretoria continua valendo.
- 11/12 (tarde): Fase 4 parcial — telas internas com o visual claro único (public/central-embed.css, injetado pela Central) e Conversas sem cabeçalho duplicado.
- 11/12 (tarde): Fase 1 — aba **Pessoas** (public/pessoas.html + /api/pessoas): uma linha por pessoa juntando Gestão de Equipe + Contatos do JOTA + Acessos.
  Auditado: as 507 pessoas dos Contatos e os 655 vendedores da Gestão aparecem (nada some). Edita Champions (mostra), CLT/PJ, celular do JOTA e JOTA ligado;
  cada campo grava no cadastro dono dele, com trilha em `pessoas_log`. Equipe (tela antiga completa) e Divergências foram para "Mais".
  Pendente: supervisores da árvore com nome repetido/vaga ("GERENTE MCD", "SUPERVISOR 37") aparecem como estão no CEVEN; perfis/telas por pessoa (Fase 3).

## Revisão de arquitetura e UI/UX (21/12/2026) — "reveja TODA a arquitetura"
**Feito e publicado em 21/12:**
- **JOTA — menu por papel.** Vendedor e supervisor já tinham; gerente (14 itens, travado na filial/gerência) e diretoria (13 itens, Brasil; `k FIL` = o item numa filial, ex.: `2 TPH`) ganharam menu em `liga_mix.js` (`MENU_GERENTE`, `MENU_DIRETORIA`). Itens escolhidos pelo que 18 gerentes/diretores perguntaram em 60 dias (1.957 mensagens). Cada item chama a MESMA pergunta do texto livre (uma resposta só). Antes: "menu" dava texto genérico e número voltava vazio.
- **Sem rota regular de 19/12 a 04/01** (`feriados.js` `semRotaRegular`): nenhuma resposta fala de visitas/rota/zerados (acabamento único `tiraRota`); pergunta direta responde que volta em 05/01. Volta sozinho em 05/01.
- Lista de vendedores do gerente: % da meta = faturado + carteira; "piores" ordena do menor; "10 piores" corta em 10. Positivação sem dia útil restante não divide por 0.
- **Justificativas** (tela): todo card do estudo sem check-in abre os casos (quem, cliente, motivo, hora em que apareceu, 1º check-in, último check-out, lote), com filtro por situação/supervisor, busca, ordenação e ações: ficha do cliente (aba Clientes da Central), vendedor na Central, WhatsApp pronto para vendedor/supervisor/gerente (o WhatsApp de quem está na Central; o JOTA não envia nada sozinho), copiar. Ranking inteiro e ordenável. No celular as tabelas viram cartão. API: `/api/estudo-justificativas?casos=semck`.
- **Central reorganizada:** Gestão = Gestão de Equipe + Pessoas. Uso do JOTA × GEROT foi para Cérebro & MONITOR.IA. Travas e Figurinhas foram para Sistema. Removidos links quebrados (Sistema > Equipe abria `/equipe.html`, que não existe, e caía na Matriz; Custos D1 apontava para `/custos.html`). O gabarito agora falha se uma aba embutida apontar para tela inexistente.
- **Ficha do vendedor:** score explicado (Resultado vale 60, Comportamento 40; cada item nota 0–100 × peso, com barra e cor); IVs com cor contra a filial e seta contra o mês anterior (sentido de cada IV: ↑ maior é melhor, ↓ menor é melhor); clicar no cliente abre a aba Clientes da Central; selo legível no modo claro.

**Pendente (ordem):**
1. Focos Prescritivos (MONITOR.IA): foco só nasce quando é ENVIADO; tela por vendedor (nome), tipo por extenso, situação enviado/cumpriu/não cumpriu e R$; "pausado" enquanto o proativo estiver desligado. Hoje: 40 focos de 19-21/12 e 111 de 17/12 sem envio; o "12% cumpridos" conta foco que ninguém recebeu.
2. Auditoria de celular (390×844) de TODAS as abas da Central, com print, e cartões por prioridade; mesma régua no gabarito.
3. Menus do vendedor/supervisor: tirar Liga (encerrada) sem quebrar a numeração no retorno de janeiro; respostas longas demais para WhatsApp (carteira do supervisor 2,5 mil caracteres, curva 2,6 mil).
4. Divergência de fonte: "venda Brasil hoje" e "como está o Brasil no mês" somam faturado/carteira por caminhos diferentes (R$ 63,51 mi x R$ 63,38 mi às 15:20 de 21/12).

### 22/12/2026 — Equipe & Acessos num botão só; carteira por mês; Recorrência
- **Equipe & Acessos** (antes: Gestão de Equipe + Pessoas + Liberar Acessos no Sistema + botão Acessos). Um botão, uma tela (`pessoas.html`). Ficha da pessoa: o que vê hoje (menu do JOTA e escopo pelo cargo, acesso à Central), assuntos liberados/bloqueados, aprovar/bloquear a Central (master), mudança de cargo/filial/grupo **com data** (agenda aplicada sozinha: na leitura da tela e 1x/hora ao abrir a Central). Cargo dado a quem só tinha Central cria o contato do JOTA; cargo de gestão ajusta o perfil da Central (nunca o master). Solicitações e divergências com o CEVEN (a Gestão de Equipe antiga) abrem por um link dentro da tela; ela agora usa o login da Central (antes pedia "Identificação da Equipe").
- Casos de janeiro: Roberto Otfinoski (TCV) vira gerente; Giani Gregolin vira supervisora de AS. Lançar na ficha de cada um com "vale a partir de" 05/01 — a equipe do supervisor continua vindo da árvore do CEVEN.
- **Ficha do vendedor:** "Recompra" virou **Recorrência** (nome do GEROT). Carteira & Cadastros: clicar no mês lista os clientes (comprou nos 2 meses / voltou / deixou de comprar / sem compra, R$ do mês, M-1, 3M, indústrias) e as colunas têm ▲▼ contra o mês anterior.
- **PENDENTE (coleta):** a pasta de Recorrência no D1 (`gerot_recorrencia_pasta`) é RECALCULADA pelo `pipeline/gerot_motor_coleta.mjs` a partir do cubo e diverge da tela Recorrência do GEROT (ex.: 1064 Nilvania MCD dez/26: D1 4/3/0, GEROT 6/5/2 = 40%). Passar a ler a tela do GEROT (lista congelada no dia 1º, dono = roteiro do Clube do mês), como já faz o `gerot_coletor_online.mjs`.
- **Supervisores (22/12):** Operação > Supervisores = `supervisores-analise.html` + `/api/estudo-supervisores` (o estudo "o que influencia a venda" foi para Cérebro > Estudos). Cruza RET (`ceven_api_supervisores_ret` + RET completo `supervisores_ret_detalhe`: nota da IA, checklist Preparação/Gôndola/Negociação/Fechamento, foto, geoloc), compromisso por vendedor (`ceven_api_compromisso_vend`) x pedido digitado (`ceven_api_pedidos`), árvore do CEVEN admin e meta fat+cart do GEROT. Dia útil = seg-sex sem feriado, fora do sem-rota (19/12-04/01), com pedido na filial. Conferido com o PDF do RET do admin (Washington API 16/12: 11h48, 15 min, nota 100, 3/3·4/4·4/4·3/3) e com a grade de dias do admin.
- **Recorrência:** diagnóstico só de leitura do `motor.pastaDoMes` do GEROT no `gerot_motor_coleta.mjs` (log PASTA_FN/PASTA_TRY); roda na próxima coleta. Depois: gravar a pasta do próprio GEROT em vez do recálculo.

### 22/12/2026 — Ficha do supervisor refeita para decisão
Vitório: "acha que ficou nível NASA? comparações? mês a mês? compromisso? consigo analisar e fazer alguma coisa?". A ficha (`/supervisores-analise.html`, API `?ficha=FIL|SUP`) agora abre na ordem:
1. **Diagnóstico**: cada item tem número e ação (🔴/🟡/🟢). Itens: frequência do RET, vendedores nunca acompanhados (com quem menos vende), RET concentrado (certo se for em quem vende abaixo da média), qualidade (etapa mais fraca e itens pulados), checklist idêntico com as mesmas falhas, visitas < 5 min, compromisso no automático (≥ 60% repete o dia anterior), compromisso fácil (digitado ≥ 1,5× o combinado) ou que não acontece (≤ 0,6×) e efeito na venda.
2. **Mês a mês**: ele, a média e o melhor da filial por indicador, com seta contra o mês anterior. RET e compromisso estão no D1 desde 26/11.
3. **Compromisso calibrado**: por vendedor, combinado/dia × digitado/dia, razão, cumpriu e quantos valores diferentes. **Mapa vendedor × dia** (✓/✗, borda azul quando o supervisor estava junto), que substitui a lista longa e o dia a dia.
4. Cards, a equipe com ⭐ **próximo RET** (nunca acompanhados, de quem menos vende para quem mais vende), o checklist compacto e as visitas do RET (recolhidas).
- O RCA do próprio supervisor (ex.: 1102 - Sup Rodrigo Farias) não conta como vendedor da equipe.

### 22/12/2026 (manhã) — Supervisores: desvios × destaques, RET a RET, tudo clicável
Pedidos do Vitório:
- "pq os cards não são clicáveis para análise?"
- "o RET é efetivo? quando o supervisor visita vende mais? o vendedor evolui comparando os RETs (dia 10 × dia 18)? durante o dia evolui?"
- "compromisso: cumpre? não cumpre?"
- "não precisa de perguntas... tratar os desvios e ver os melhores para parabenizar"
- "como vou ver por vendedor?"

O que a ficha mostra, de cima para baixo:
- **Por vendedor**: um botão por vendedor. O detalhe dele traz a tabela **RET a RET** (uma coluna por RET) com:
  - nota da IA e etapas, com ▲▼ contra o RET anterior;
  - o que faltou, clientes visitados e quantos compraram em até 7 dias;
  - a venda e o compromisso do dia;
  - clientes/dia nos 5 dias antes e nos 5 depois;
  - a observação do supervisor.
  Abaixo vêm o compromisso dia a dia e as visitas.
- **11 indicadores clicáveis**:
  - RET, nota, cliente que comprou, R$ do dia com ele junto;
  - 5 dias depois, nota do 1º ao último RET, nota no mesmo dia;
  - compromisso cumprido, compromisso com ele junto, compromisso calibrado, meta.
- **🔴 Desvios para tratar × 🏆 Destaques para parabenizar**. Os destaques incluem:
  - o supervisor, quando é o melhor da filial;
  - quem evoluiu entre os RETs;
  - quem positivou mais depois do RET;
  - quem vende mais com ele junto;
  - quem cumpre um compromisso que puxa;
  - RET com nota máxima que virou pedido.
- **Gráficos de pontos ligados** por vendedor (verde = subiu, vermelho = caiu): R$ do dia sem × com ele, clientes/dia antes × depois do RET e nota do 1º × último RET.
- Mês a mês (🏆 = melhor da filial), equipe, checklist e visitas.

Contas corrigidas (o gabarito agora roda a ficha num D1 de teste com o caso conhecido):
- **RET que virou pedido**: conta o pedido do cliente visitado até 7 dias depois, feito por qualquer vendedor. Exemplo: a Rei Pet (TPH) foi visitada em 07/12 e comprou R$ 47 mil em 10/12.
- **Efeito com ele junto**: mediana do R$ do dia e média de clientes com pedido, sempre no mesmo vendedor. A conta antiga caía pela média; o Leandro, do Jefferson, dava −43% por pedidos de R$ 106 mil e R$ 79 mil em dias sem ele.
- **Compromisso**: lido pelos dias cumpridos. Até 30% dos dias = não acontece; de 30% a 80% = calibrado; 80% ou mais = fácil demais.
- O RCA do próprio supervisor (ex.: 526 Jefferson, 1102 Sup Rodrigo Farias) fica fora da equipe. A venda nesse código aparece em separado, como "Vende na própria carteira".

### 28/12/2026 — Recorrência: o GEROT entrega a lista pronta
O log da coleta 52274302635 mostrou como a tela do GEROT monta a "Lista do dia 1º · recuperação":
- A lista vem **pronta e congelada** em `C.objetivo` (`ref` = dia 1º, `geradoEm` = quando foi congelada), dentro do bloco `recencia` do cubo. Nós recalculávamos (D-90..D-31 sem compra em D-30..D-1) e por isso divergíamos: Nilvania MCD 1064 deu 4/3/0 no D1 contra 6/5/2 no GEROT.
- **Dono**: `recFonteDono(mês)` = `clube` (roteiro do Clube da Venda do mês) ou `cliven` (carteira Cliven do mês). Cliente sem dono fica "fora do roteiro" ou "fora da Cliven", com o vendedor e o supervisor da última compra, e **não entra na meta de 80%**.
- A partir de `REC_SO_ATIVOS_DESDE`, só entram clientes **ativos na Cliven no dia 1º**.
- Situação de cada cliente: **positivou** (faturou), **na carteira** (pedido pendente) ou **N dias** sem compra.
- Próximo passo: o diagnóstico só de leitura (`RECORR_OBJ`) registra apenas a forma de `C.objetivo` (chaves, tipos e tamanhos, sem cliente nem valor). Com a forma em mãos, `extrairRecorrenciaERfv` passa a usar a lista do GEROT em vez de recalcular, e o diagnóstico sai. Despejar a lista com CNPJs no log do Actions foi bloqueado, com razão: dado de cliente não vai para o log.
