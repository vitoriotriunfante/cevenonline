# writing_A — Textos das telas (UX writing) · Central JOTA · 10/12/2026

## 1. Nota: 5/10
Os textos de negócio são bons onde alguém parou para escrever: legendas do Estudo de Vendedores ("Item sem dado sai da conta (nada é estimado)"), Justificativas ("muita justificativa no fim do dia = lançada sem visitar") e Divergências. A Central, porém, mistura três vozes: a de **engenharia** (D1, Endpoint, Telemetria, Onda 1, legado, Portão Contábil), a de **siglas internas** (IV, RCA, TMF, p.p., jsc, RV) e a de **marketing em inglês/maiúsculas** (MONITOR.IA, "Central de Decisão & Disparo", "Lances Apitados"). Os nomes das abas não dizem o que o usuário faz lá, e os estados de carregar/vazio/erro têm 6 grafias diferentes. Para gerente/supervisor no celular, metade das telas está ilegível sem o Vitório ao lado.

## 2. Os 10 problemas mais graves

1. **Abas com nome de sistema, não de tarefa** — `public/centraljota.html:56-71`.
   Atual → proposto: `JOTA` → **Conversas** · `MONITOR.IA` → **Alertas** · `Cérebro` → **Regras dos alertas** · `Estudos` → **Estudos** (ok) · `Vendedores (estudo)` → **Vendedores** · `Sala de Controle` → **Saúde dos dados** · `Custos` → **Custo do sistema** · `Meu JOTA` → **Minhas mensagens** · `Equipe` → **Equipe** (ok). "JOTA" vira o nome do assistente, não de uma aba (hoje "JOTA" e "Meu JOTA" e "Converse com o JOTA" competem).

2. **"D1" exposto ao usuário** — `monitoria.html:81,92-94`, `saude.html:56`, `custos-d1.html`, `contatos.html:928`.
   `Mensagens Geradas pelo Analista IA & Simulações (D1)` → **Mensagens preparadas e testes**; `🧪 Simular Onda 1 (D1)` → **Testar envio (ninguém recebe)**; `⚡ Detectar Eventos (D1)` → **Procurar alertas agora**; `👥 Piloto Supervisores (D1)` → **Teste com supervisores**; `💰 Custos D1` → **Custo do sistema**; `Pedidos divergentes Winthor × D1` → **Pedidos que não batem com o Winthor**.

3. **Siglas sem explicação no Estudo de Vendedores** — `estudo-vendedores.html:76` (cabeçalho) e `:143-166`.
   `Justif. sem check-in` (campo jsc) ok no texto, mas `Result.` → **Resultado**, `Comport.` → **Comportamento**, `Fil` → **Filial**, `Pos` → **Positivação**, `Recomp` → **Recompra**, `Fat (tend.)` → **Faturamento (tendência)**. No celular, abreviar com "?" ao lado, nunca sem. `📊 IVs do GEROT (Visão Campo)` → **📊 Indicadores de visita (GEROT)**; `O GEROT não tem os IVs deste vendedor.` → **O GEROT ainda não tem indicadores de visita deste vendedor.**

4. **"RV" e "4 metas do RV"** — `estudo-vendedores.html:132-134`. `4 metas do RV — dezembro/2026` → **Remuneração variável (RV): as 4 metas de dezembro/2026**. A explicação "captação ÷ ideal de hoje" fica, mas com "?" no glossário.

5. **Sala de Controle em jargão técnico** — `saude.html:6,89,114,123`.
   `CEVEN — Sala de Controle v2 (GEROT + Clube)` → **Saúde dos dados**; `GEROT Oficial & Portão Contábil` → **Faturamento oficial (GEROT)**; `Filiais (Consolidado GEROT + Clube Hoje)` → **Filiais hoje: faturado e pedidos**; `RCAs Gestão` → **Vendedores na Equipe**; `TMF (dias)` → **Prazo médio (dias)** (confirmar o significado com o Vitório antes); `Carteira Pend.` → **Carteira pendente**; `CEVEN (legado desligado)` → remover da tela (não é informação para o usuário); `--:--:--` → **sem dado**; `painel para print (/tvs)` → **Painel das TVs para imprimir**.

6. **MONITOR.IA: título em CAIXA ALTA e promessa vaga** — `monitoria.html:6,53`, `contatos.html:670`. `MONITOR.IA · Central de Decisão & Disparo` → **Alertas da equipe: quem foi avisado e o que melhorou**. Colunas `Conv. dia` / `Conv. D+1` / `Ação 24h` / `Barrados` / `Controle` → **Compraram no dia** / **Compraram no dia seguinte** / **Agiu em 24 h** / **Não enviados (trava)** / **Grupo de comparação**. `p.p.` → **pontos** ("+3 pontos").

7. **Custos em inglês técnico** — `custos-d1.html`. `Telemetria e Custos Cloudflare D1` → **Quanto o sistema leu hoje**; `Rota / Endpoint` → **Consulta**; `Média ms` → **Tempo médio (ms)**; `Linhas Lidas no D1` → **Registros lidos**; `Consumo por Rota (Selects e Linhas Escaneadas)` → **O que mais gastou hoje**; `Lances Apitados Hoje` → **Lances de hoje**.

8. **Estados de carregar/vazio/erro inconsistentes** — `Carregando…` / `carregando…` / `Carregando dados...` / `Carregando conversas...` (`contatos.html:706,715`) / `carregando o cubo…` (`mix.html:916`, "cubo" é jargão). Vazios: `Fila vazia.`, `Nada neste filtro.`, `Nenhum problema detectado nos sistemas ativos.`. Padronizar (ver §3): `carregando o cubo…` → **Carregando os produtos…**; `Fila vazia.` → **Nenhum pedido na fila.**; `Nenhum problema detectado nos sistemas ativos.` → **Tudo funcionando agora.**

9. **Mensagem de bloqueio genérica** — `estudo-vendedores.html:83`, `cerebro.html` (`Entre pela Central JOTA (senha da Diretoria).` aparece também quando a API falha). Separar: sem senha → **Esta tela abre pela Central JOTA. [Ir para a Central]**; falha da API → **Não consegui carregar agora. Tente de novo em 1 minuto. [Tentar de novo]**. Nunca culpar a senha quando o erro foi outro.

10. **Botões em caixa alta e verbos de sistema** — `divergencias.html` (`APROVAR`, `REJEITAR`, `MOSTRAR`, `NÃO MOSTRAR`, `NOVO`), `contatos.html:1965` (`Aguardando OK`), `estudo-vendedores.html` (`Gravar`). → **Aprovar**, **Recusar**, **Mostrar na TV**, **Não mostrar na TV**, selo **Novo**; `Aguardando OK` → **Esperando sua aprovação**; `Gravar` → **Salvar**. Também: `RCA (código)` (`contatos.html:917`) → **Código do vendedor**; `5 piores por filial (score)` → **5 piores notas de cada filial**.

## 3. Proposta: padrões para todas as telas

**Guia de tom da Central**
- Fala como um colega de vendas, não como o sistema: "Não consegui carregar", não "Erro 500"; "Tudo funcionando", não "Nenhum problema detectado".
- Português do Brasil, frases curtas, verbo no começo do botão (Salvar, Aprovar, Enviar, Ver detalhes). Sem CAIXA ALTA (exceto siglas de filial: TBL, TPH).
- Nunca mostrar nome de tecnologia: D1, Cloudflare, endpoint, cron, legado, v2, Onda 1, cubo, select. Se a informação técnica for necessária (Custos), traduzir para "o sistema".
- Número sempre com unidade e período: "62% compraram (60 dias)". Diferença de porcentagem = "pontos".
- Pessoa sempre "436 - Nome"; filial pela sigla canônica.
- Quando falta dado: **"sem dado"** (minúsculo, cinza) — nunca "—", "--:--", "null", "0" ou estimativa.
- Emoji: no máximo um por título, só como ícone da seção; nunca em botão de ação destrutiva.

**Três estados fixos (todas as telas)**
- Carregando: **"Carregando {o quê}…"** (com reticências de 1 caractere).
- Vazio: **"Nenhum {item} {condição}."** + o que fazer ("Mude o filtro de filial").
- Erro: **"Não consegui carregar {o quê}. [Tentar de novo]"**.

**Siglas**: na primeira aparição de cada tela, por extenso ou com "?" ao lado; o "?" abre a linha do glossário.

**Glossário (texto do "?")**
- **GEROT** — sistema oficial de faturamento e metas; o número que vale para a meta.
- **Clube** — app onde o vendedor faz check-in, pedido e justificativa no cliente.
- **CEVEN** — sistema da equipe (quem é vendedor de quem, rotas).
- **JOTA** — o assistente de WhatsApp que responde a equipe.
- **Alertas (MONITOR.IA)** — avisos automáticos para vendedor, supervisor e gerente quando algo foge do normal.
- **Regras dos alertas (Cérebro)** — quando um alerta dispara e para quem vai.
- **+MIX** — lista de produtos que cada cliente deveria comprar; "dias usando +MIX" = dias em que o vendedor abriu o app.
- **RV** — remuneração variável: o prêmio do mês pelas 4 metas.
- **Tendência** — quanto o faturamento vai dar no fim do mês se o ritmo de hoje continuar (do GEROT).
- **Positivação** — clientes que compraram no mês ÷ meta de clientes.
- **Recompra** — clientes que voltaram a comprar no período.
- **Eficácia** — % das visitas que viraram pedido.
- **Eficiência** — % dos clientes da rota que foram visitados.
- **Indicadores de visita (IV)** — eficácia, eficiência, horários e tempo de visita, vindos do GEROT.
- **Justificou sem check-in** — disse por que o cliente não comprou sem ter registrado presença nele.
- **Score** — nota 0–100: Resultado (60) + Comportamento (40); item sem dado sai da conta.
- **Lance** — pedido que pontua na Liga.
- **Divergência** — vendedor que está no CEVEN e não na Equipe (ou o contrário).
- **Canal V/P** — varejo; os que entram em rota e eficácia.
- **Pontos (p.p.)** — diferença entre duas porcentagens (de 40% para 43% = +3 pontos).

## 4. As 3 primeiras ações
1. Renomear as abas em `centraljota.html:56-71` (só o array ABAS; uma linha cada) — maior ganho, menor risco.
2. Varredura "zero D1/jargão técnico" em `monitoria.html`, `saude.html`, `custos-d1.html`, `contatos.html` com a tabela do §2 (itens 2, 5, 6, 7).
3. Criar um `public/glossario.js` com o glossário acima e um componente "?" usado pelos cabeçalhos do Estudo de Vendedores (`:76`) primeiro, junto com os 3 estados fixos.
