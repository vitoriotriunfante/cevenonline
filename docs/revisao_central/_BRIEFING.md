# Briefing comum — revisão da Central JOTA (10/12/2026)

## Contexto
- Projeto: c:\Users\vitorio.neto\Documents\Projetos IA\CEVEN várias telas (Windows; ferramenta Bash = Git Bash).
- Central JOTA = painel web + app instalável (PWA) de uma distribuidora (Triunfante, 11 filiais). Hoje usam o dono (Vitório, diretoria) e uma analista: acompanham vendas (GEROT), equipe de vendedores, alertas, planos de ação e conversam com o "JOTA" (assistente de WhatsApp). Depois podem entrar gerentes e supervisores. Uso pesado no CELULAR.
- Casca: public/centraljota.html (Início + "Converse comigo" + abas em iframe). Abas → arquivos: JOTA=public/contatos.html, Equipe=public/gestao-equipe.html, Divergências=public/divergencias.html, MONITOR.IA=public/monitoria.html, Cérebro=public/cerebro.html, Estudos=public/estudo.html, Vendedores=public/estudo-vendedores.html, +MIX=public/mix.html, Supervisores=public/supervisores.html, Sala de Controle=public/saude.html, Custos=public/custos-d1.html, Meu JOTA=public/meu-jota.html, Justificativas=public/justificativas.html (confirme com ls; algum pode ter outro nome).
- APIs que as telas leem: functions/api/*.js (ex.: central-resumo.js, estudo-vendedores.js, estudo-justificativas.js, jota-conversa.js).
- Identidade: mascote 3D do JOTA em public/jota/figurinhas/*.webp (veja algumas com Read), vermelho da marca #c8102e, ícone public/app-jota/icone-512.png.
- Régua de qualidade atual: docs/CENTRAL_JOTA_REFORMULACAO.md. Regras de negócio: CLAUDE.md na raiz.
- Print real do Início (desktop) enviado pelo dono: C:\Users\vitorio.neto\AppData\Local\Temp\claude\2b7de701ed87a1db\262ec5ec-0410-4552-86ef-02fbedd0140b\images\42.png

## Como ver as telas
Chrome headless: "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --window-size=W,H --screenshot=ARQ "file:///CAMINHO".
- Não fica abaixo de ~500 px: para 390 px, faça uma página com <iframe src="tela.html" style="width:390px;height:844px;border:0"> e fotografe essa página.
- As telas pedem senha e buscam /api (sem dados localmente): copie para a SUA pasta de rascunho, injete <style>#login{display:none!important}</style> e dados de exemplo se precisar, só para avaliar layout. Não escreva regex dentro de heredoc (quebra); use arquivos .js.
- Rascunho: C:\Users\vitorio.neto\AppData\Local\Temp\claude\s\429367014229\scratchpad\revisao\<seu_codigo>\ (crie).

## Regras
- NÃO edite arquivo do projeto (só o seu parecer). NÃO publique, NÃO faça commit, NÃO acesse banco de dados nem chame APIs de produção.
- Nunca exiba credenciais (.env, chaves, tokens).
- Negócio: nunca inventar dado ("sem dado" quando faltar); vendedor/supervisor sempre "436 - Nome"; canais V/P são varejo.

## Entrega
Parecer em docs/revisao_central/<seu_codigo>.md, em português, até ~1200 palavras:
1. Nota 0–10 do estado atual, com justificativa.
2. Os 10 problemas mais graves em ordem, cada um com tela/arquivo (linha quando der), o que está errado e a correção CONCRETA.
3. A proposta da sua especialidade (padrões/regras que todas as telas devem seguir).
4. As 3 primeiras ações.
Ao final responda com um resumo de 5 linhas.
