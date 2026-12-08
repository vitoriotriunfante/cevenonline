# MONITOR.IA — Diário do Analista

Meta única até 18/12/2026: conversão de visita em pedido **35% → 50%** (Brasil, só varejo). Conversão = `visitou=1 AND converteu=1` sobre `visitou=1` em `fato_visita` (mesma definição de `/api/monitoria-funil`). Relatório novo sempre no topo. Fonte: D1 produção (`fato_visita`, `monitoria_eventos`, `monitoria_envios`, `jogo_envios`, `plano_acao_dia`, `planos_cobranca`, `bot_msgs`, `monitoria_experimento`), leitura via `wrangler d1 execute --remote` e `/api/monitoria-funil`. Sem dado = "sem dado"; nunca número inventado.

---

## 📅 08/12/2026

### 1) Rodou hoje? (falhas primeiro)
- 🔴 **Falha — `plano_acao_dia` sem TPA hoje.** A varredura da noite leu plano de 10 das 11 filiais entre 06:02:59 e 06:03:05 (SP); TPA não tem linha para `data_ref='2026-12-08'`. `planos_cobranca` de TPA saiu mesmo assim hoje (2 BLOQUEADO_COTA), ou seja a cobrança rodou sobre plano desatualizado (ou sem plano) para essa filial.
- 🔴 **Falha — envio travado.** 1 linha em `monitoria_envios` ficou em `ENVIANDO` sem virar `ENVIADO`/`ERRO`: regra `PILOTO:bloqueados_1530`, destino TIAGO MARTINES OTAVIANO (MCD), `enviado_em` 16:36 (SP) — mais de 2h parado quando medido (19:19 SP), nunca reprocessado.
- ⚠️ `PILOTO:compromisso` enviou **0** hoje e **0** ontem: 100% dos gerados ficaram fora pela cota/rodízio/prioridade 2 dias seguidos (hoje: 11 ADIADO_RODIZIO + 4 ADIADO_PRIORIDADE + 7 CONTROLE = 22, 0 ENVIADO; ontem: 16+3+5=24, 0 ENVIADO). A regra existe mas, nas condições atuais de cota, nunca sai.
- ✅ Avisos gerais hoje (`monitoria_envios`): 51 ENVIADO, 52 CONTROLE, 55 ADIADO_RODIZIO, 4 ADIADO_PRIORIDADE, 46 SO_REGISTRO.
- ✅ Jogo (Champions, `jogo_envios` hoje): 7 ENVIADO, 6 BLOQUEADO_COTA.
- ✅ Cobrança do plano (`planos_cobranca` hoje): 19 ENVIADO, 24 BLOQUEADO_COTA.

### 2) Resultado do dia
- Conversão Brasil hoje (`fato_visita`, 08/12): **1.380/3.729 = 37,0%**.
- Conversão últimos 5 dias úteis (`/api/monitoria-funil`, janela que o próprio sistema usa): **33,6%** — ainda abaixo da base de 35% citada na meta; faltam 16,4 p.p. para 50% até 18/12.
- Por filial hoje (visitou ≥20): topo TBL 46,0%, ABC 46,5%, TSJ 45,1%, TCV 44,9%; fundo MCD 26,0%, TPA 26,4%.
- Por filial últimos 5 dias úteis (02,03,04,07,08/12 — 05/12 descartado, `fato_visita` quase vazio nesse dia, 5 visitas no Brasil todo): fundo **TPA 21,7%** e MCD 26,1%; topo TBL 44,5% e TCV 43,2%.
- Por supervisor hoje (visitou ≥15): topo IGOR RODRIGUES DUARTE (TBL) 77,8% (72 vis.), IVONEI PEDRO DE MOURA (ABC) 60,8% (79 vis.); fundo ALYFER PEREIRA MENDES (MCD) 0% (22 vis., 0 pedido), ELIENAY VIANA DA SILVA (TCG) 5,6% (18 vis.).
- Grupo controle × tratamento (`monitoria_experimento`, período dez26, desde 02/12): Tratamento 36,3% (7.956 vis.) × Controle 33,0% (8.039 vis.) → efeito líquido (DiD) **+1,8 p.p.**, p=0,425, IC90% [-1,9; 5,5] → **sem efeito comprovado**; no ritmo atual faltam ~30 dias úteis de dado para provar.

### 3) Hipóteses
Primeira entrada do diário — não há hipótese anterior registrada. Começo pelas 3 que já estão embutidas no motor do MONITOR.IA (dou o veredito com o número de hoje) e proponho 2 novas.

| # | Hipótese | Teste de hoje | Número | Veredito |
|---|---|---|---|---|
| H1 | O alerta do MONITOR.IA (piloto, geral) aumenta a conversão do supervisor tratado vs controle | DiD Tratamento × Controle desde 02/12 | +1,8 p.p., p=0,425 (IC90% -1,9 a 5,5) | **sem dado suficiente** (faltam ~30 dias úteis) |
| H2 | Entre os alertas por evento, "sem check-in" é o que mais muda a conversão do vendedor citado no dia seguinte | conv_dia_alerta → conv_dia_seguinte, 362 casos | 31,5% → 32,3% (+0,8 p.p.) | **confirmada (efeito fraco)** — maior delta positivo da lista, mas pequeno (devolução tem +0,1 p.p. em 101 casos) |
| H3 | Virar "justifica_tudo" e "just_zero" só registro (sem enviar) foi certo porque o alerta não mudava a conversão | conv_dia_alerta → conv_dia_seguinte | justifica_tudo: 31,4%→31,1% (-0,3 p.p., 468 casos); just_zero: 28,7%→25,9% (-2,8 p.p., 69 casos) | **confirmada** |

Novas (com teste proposto):
- **H4 — Vendedor com volume alto de visitas e conversão muito baixa é "visita de fachada" (não tenta vender), não "zerado por falta de rota" — os alertas atuais (zerados_14h, sem_checkin) não pegam esse caso.** Exemplo de hoje: EDUARDO CABRAL SOARES DA SILVA (TPA) — 169 a 181 visitas/dia nos últimos 5 dias úteis, conversão 21,3%→21,5%→17,8%→15,4%→14,9% (caindo, nunca passou de 22%). Teste proposto: a partir de hoje, separar vendedores/supervisores com ≥100 visitas/dia e conversão <20% por ≥3 dias seguidos; acompanhar se algum alerta existente os atinge e se a conversão muda no dia seguinte. Hoje: **sem dado** (recorte novo, começa a acompanhar a partir de agora).
- **H5 — A filial TPA converte abaixo da média do Brasil de forma persistente, não é um dia ruim isolado — pede investigação de causa (mix de cliente/canal), não só cobrança de vendedor.** Teste: comparar conversão de TPA com a média Brasil, dia a dia, últimos 5 dias úteis. Número: TPA 21,7% vs Brasil 33,6% nos 5 dias (gap 11,9 p.p.); hoje isolado TPA 26,4% vs Brasil 37,0% (gap 10,6 p.p.) — TPA foi a filial mais baixa ou 2ª mais baixa em todos os 5 dias. Veredito: **confirmada** (persistente).

### 4) Ajustes recomendados (recomendação apenas — não mudei envio, regra nem cota)
- `PILOTO:compromisso`: 0% de envio real 2 dias seguidos (0/22 hoje, 0/24 ontem, tudo barrado por cota/rodízio/prioridade) — revisar a prioridade dessa regra especificamente, porque hoje ela nunca vence o rodízio.
- EDUARDO CABRAL SOARES DA SILVA (TPA): candidato a um alerta específico de "alto volume, baixa conversão" — nenhum alerta hoje cobre esse padrão (169-181 visitas/dia, conversão caindo de 21,3% para 14,9% em 5 dias).
- TPA e MCD (21,7% e 26,1% nos últimos 5 dias úteis, as duas piores filiais do Brasil): checar se o padrão é de mix/canal de cliente antes de redirecionar conteúdo de aviso ou cobrança — investigar causa primeiro.
- Envio travado (TIAGO MARTINES OTAVIANO, MCD, `bloqueados_1530`) e falta de `plano_acao_dia` de TPA hoje são falhas operacionais do cron, não de regra — sinalizar para quem mantém a varredura.
