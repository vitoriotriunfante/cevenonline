# Champions Triunfante 2026: auditoria final dos vencedores

Esta pasta é a prova dos vencedores, para responder a qualquer reclamação.

- Temporada: 13/10 a 18/12/2026, com 47 rodadas.
- Encerramento: 18/12/2026, às 18h00 de Brasília.
- Auditoria feita em 18/12/2026, depois do fechamento do último dia.

## Resultado auditado

| Categoria | Premiados |
|---|---|
| Filiais (pódio) | 1º TSJ (151), 2º ABC (141), 3º TBL (141) |
| Gerentes (pódio) | 1º Saldanha (TSJ), 2º Marcos (ABC), 3º Fábio Machado (TBL) |
| Supervisores Varejo (5) | Washington (API), Gessandro (TCV), Ana Yamato (TSJ), Victor Hugo (TSJ), Kleberson (TBL) |
| Supervisores AS (5) | Anderson Correia (API), Allison (TPH), Missaid (ABC), Yasmim (TCA), Alessandro (API) |
| Vendedores Varejo (7) | Luis Felipe (TCV), Fernanda (TSJ), Mônica (TSJ), Carlos Hanna (TCV), Graciela (TCV), Waldemar (TSJ), Elton (ABC) |
| Vendedores AS (3) | Anderson Kosowski (API), Anderson Silva (TPH), Bruno Costa (TPH) |

### Empates no corte e como cada um foi decidido

A regra de desempate da tabela é a do gerador: pontos, depois vitórias, depois saldo de gols (SG). No AS a ordem é pontos, depois vitórias, depois pontos de lances.

- **ABC e TBL, 141 pts:** mesmas vitórias (29). O saldo de gols decide: ABC +46.382, TBL +41.981. ABC fica em 2º e TBL em 3º, os dois no pódio.
- **Vendedores Varejo, 7º lugar:** Elton (ABC) e Rafael Cabral (TBL) têm 189 pts. Elton tem 42 vitórias e Rafael 40, então Elton entra.
- **Supervisores AS, 5º lugar:** Alessandro, Luis Thiago e Cristiano têm 26 pts e 8 vitórias. Os pontos de lances decidem: 120, 40 e 20. Alessandro entra.
- **Vendedores AS, 3º lugar:** oito vendedores têm 30 pts (10 vitórias em 10). Os pontos de lances decidem:
  - 1.639 Kosowski
  - 1.586 Anderson Silva
  - 1.554 Bruno Costa
  - 1.292 Cíntia
  - 1.274 Rodrigo

  Os três primeiros entram.

## O que foi conferido

1. **Lance por lance.** Os 131.150 lances da temporada passaram pela auditoria automática (`/api/cron-auditoria-lances`), dia a dia. O detalhe está em `01_auditoria_lances_por_dia.jsonl`.
   - Até 17/12 houve 0 falhas, porque o fechamento de cada dia já tinha retirado os lances sem prova.
   - Em 18/12 houve 10 gols "meta 1º tempo" com o check-in de prova de outro dia. O fechamento retirou os 10 (`01b_falhas_18-12.json`), e nenhum deles era de quem está perto do corte.
   - No total, 588 lances foram retirados na temporada, cada um com o motivo, em `05_lances_retirados_pela_auditoria.jsonl`.
2. **Fechamento.** Os 47 dias úteis estão fechados, ou seja, congelados com os lances e as regras daquele dia. Os feriados 02/11 e 20/11 não contam. O resumo está em `05_resumo_por_dia.json`.
3. **Recálculo independente da tabela inteira** com o mesmo gerador (`scratch/build_brasileirao_dataset.py`), em dois momentos:
   - antes do fechamento: `02_*`;
   - depois do fechamento: `04_*`.

   A comparação com o placar publicado está em `04_comparacao_final.txt`. Em todas as categorias os nomes premiados são os mesmos. Filiais, gerentes e Varejo deram os mesmos pontos. No AS, 72 linhas mudaram de pontos porque a semana de 14 a 18/12 fechou, mas os premiados não mudaram.
4. **Soma conferida dos 449 vendedores.** Para cada um, a soma dos pontos de cada dia mais a semana invicta e as ações especiais é igual aos pontos da tabela, sem nenhuma divergência. O dia a dia de todos está em `08_extrato_dia_a_dia_vendedores.json`, e o dos premiados e do corte em `08_EXTRATO_DIA_A_DIA_VAREJO.md`.

## Arquivos

| Arquivo | O que é |
|---|---|
| `05_lances_temporada.jsonl.gz` | Todos os lances contados, exatamente como a pontuação usou. Cada um traz dia, hora, filial, vendedor, supervisor, cliente, regra, pontos, multiplicador e prova (pedido, check-in). |
| `05_lances_retirados_pela_auditoria.jsonl` | Os lances retirados, com o motivo de cada um. |
| `04_recalculo_FINAL_pos_fechamento.json` | A tabela final completa: filiais, gerentes, supervisores, vendedores e AS. |
| `00_publicado_17h49.json` | O placar que estava publicado na hora do encerramento. |
| `07_EXTRATOS_PREMIADOS.md` e `07_extratos/*.csv` | Os premiados e os 3 primeiros abaixo do corte de cada categoria, com todos os lances de cada um em CSV (abre no Excel). |
| `08_*` | O extrato dia a dia: saldo do dia, depois o resultado (V, E ou D), depois os pontos. |
| `06_regras_vigentes/` | As regras e a pontuação em vigor (`regras.js` e `pontuacao_brasileirao.json`) e a versão do código. |
| `SHA256SUMS.txt` | A impressão digital de cada arquivo, que prova que nada foi alterado depois. |
| `compara.cjs`, `gerar_extratos.cjs`, `baixar_lances.cjs` | Os scripts que geraram tudo isto, para refazer quando precisar. |

A fonte de tudo é o D1 de produção (`tv_lances`, `liga_fechamento` e `lances_excluidos_liga`), que continua guardado.
