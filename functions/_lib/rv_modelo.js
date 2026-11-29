// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/rv_modelo.js
// O QUE É: a regra da RV do vendedor de VAREJO (modelo de remuneração do app "Minha RV", prototipo_vender_v19, "como no motor da apuração").
//   RV base R$ 2.500 = Faturamento R$ 1.000 + Positivação R$ 750 + Recorrência R$ 500 + Mix R$ 250.
//   Escada: < 85% = 0 · 85% = 30% · 90% = 60% · 100% = 130% · 110% = 150% do peso. Abaixo de 85% do faturamento nada paga.
//   Positivação, recorrência e mix usam o MENOR % entre o indicador e o faturamento; recorrência paga no máximo 100%.
// USO NO PAINEL DO JOTA (Vitório, 28/11/2026: "temos o modelo de remuneração e todos os dados... é só calcular"):
//   só Faturamento + Positivação (R$ 1.750 de peso), porque meta de recorrência e de mix por vendedor não estão na base.
//   É a RV que a regra paga para aquele % de meta, não o valor pago pela Adm. de Vendas.
// =========================================================================
export const PESO_RV = { fat: 1000, pos: 750, rec: 500, mix: 250 };
export const faixaRV = (p) => (p < 0.85 ? 0 : p < 0.9 ? 0.3 : p < 1 ? 0.6 : p < 1.1 ? 1.3 : 1.5);

// pctFat e pctPos em % (ex.: 104.2). Devolve null sem % de faturamento (nunca inventa).
export function rvFatPos(pctFat, pctPos) {
  if (pctFat == null || !isFinite(pctFat)) return null;
  const fp = pctFat / 100, fat = PESO_RV.fat * faixaRV(fp);
  const pos = pctPos == null || !isFinite(pctPos) ? 0 : PESO_RV.pos * faixaRV(Math.min(pctPos / 100, fp));
  return { fat, pos, total: fat + pos };
}
