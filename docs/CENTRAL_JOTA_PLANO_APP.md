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
