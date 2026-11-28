# Simulador & Redesenho da RV — Grupo Triunfante

Esta pasta concentra de forma isolada o estudo, o diagnóstico com dados reais (D1 `ceven_noc_d1`) e o simulador comparativo (**Modelo Atual vs. Novo Modelo de Remuneração Variável**).

> **Regra de isolamento:** nada dentro de `simulador_rv/` altera os projetos em produção (`public/`, `functions/`, `pipeline/`, `worker-cron/`, `migrations/`, `schema.sql`), grava no D1 de produção ou chama APIs do CEVEN. Todas as consultas ao D1 são estritamente somente leitura (`SELECT`).

---

## Arquivos desta pasta

| Arquivo | O que contém |
|---|---|
| [README.md](README.md) | Índice e plano de trabalho em 4 etapas |
| [INVENTARIO_DADOS_D1.md](INVENTARIO_DADOS_D1.md) | Auditoria ao vivo das tabelas GEROT, DRE, Recorrência, Campo, Clube e Gestão de Equipe no `ceven_noc_d1`, mais as 4 lacunas objetivas |
| [REGRAS_MODELO_ATUAL_E_ANALISE.md](REGRAS_MODELO_ATUAL_E_ANALISE.md) | Regras canônicas da RV atual (Varejo e AS, Vendedor e Supervisor), divergência encontrada no protótipo v19, 6 distorções estruturais e integração com o app |
| [referencias/texto_analista_rv.md](referencias/texto_analista_rv.md) | Texto completo enviado pelo analista + transcrição dos 2 infográficos oficiais do Varejo |
| [referencias/documento_passagem_forca_de_vendas.md](referencias/documento_passagem_forca_de_vendas.md) | Documento de passagem *Força de Vendas Triunfante: aba do Cliente e Vender* (26/11/2026) |
| [referencias/prototipo_vender_v19.html](referencias/prototipo_vender_v19.html) | Protótipo navegável completo do Minha RV + Vender (v19, 06/11/2026, dados fictícios) |

---

## Plano de Trabalho (4 Etapas)

1. **Etapa 1 — Diagnóstico Real ("Como está hoje")**
   - Extrair snapshot somente leitura do `ceven_noc_d1` (`2026-10` fechado + `2026-11` com `gerot_dre_mes`, `gerot_recorrencia_pasta` e `gerot_campo_mes`) e apurar o pagamento real de RV + Comissão por filial, supervisor, vendedor e faixa de atingimento.
2. **Etapa 2 — Motor Parametrizável de Simulação**
   - Construir o motor em JS/Node com o **Modelo Atual** (regra oficial, Positivação independente) lado a lado com um **Novo Modelo configurável** (curvas suaves/lineares vs. degraus, pesos, gatilhos, alinhamento Vendedor × Supervisor, margem de contribuição, descontos, bonificações e campo).
3. **Etapa 3 — Simulador Visual Interativo**
   - Interface HTML standalone (no padrão visual do Minha RV) para simular cenários "Hoje vs. Proposta" por filial, supervisor e vendedor, medindo impacto no orçamento total (`% sobre faturamento`, `% sobre margem de contribuição`) e distribuição de ganhadores/perdedores.
4. **Etapa 4 — Proposta Executiva**
   - Consolidar as regras validadas, simulações de sensibilidade e especificação pronta para a Administração de Vendas levar ao motor único (`calcIndicadorRV` / `motor.js`).
