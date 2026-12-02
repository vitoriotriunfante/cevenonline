// =========================================================================
// FICHA DO ARQUIVO: functions/_lib/feriados.js
// O QUE É: lista ÚNICA de feriados nacionais para as functions (mesma de scratch/build_brasileirao_dataset.py e do worker-cron).
// REGRA (Vitório, 13/10/2026: "feriado não pode contar para a liga!!! já falamos"): em feriado o coletor NÃO gera lance
//        (nem cartão, nem pênalti, nem gol): nada aparece na TV, no VAR, na notificação dos supervisores nem no fechamento.
// =========================================================================
export const FERIADOS = new Set([
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01',
  '2026-06-04', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
  '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21', '2027-05-01', '2027-05-27', '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25'   // 2027 (Carnaval 08-09/02, Sexta Santa 26/03, Corpus Christi 27/05)
]);
// SEM EXPEDIENTE (Vitorio, 02/12/2026: 'esse mes vamos trabalhar apenas ate o dia 18... tudo que calcula dias uteis precisa levar em consideracao'):
// de 19 a 31/12/2026 nao e dia util (meta, ritmo, necessidade por dia, Liga, alertas). Fica separado dos feriados para ser facil mudar.
export const SEM_EXPEDIENTE = new Set(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
export const ehFeriado = (diaISO) => FERIADOS.has(String(diaISO || '').slice(0, 10)) || SEM_EXPEDIENTE.has(String(diaISO || '').slice(0, 10));

// FIM DE SEMANA NAO TEM LANCE (Vitorio, 19/10/2026: "final de semana nao quero nenhum lance"): sabado e domingo o coletor e a TV nao geram nada.
export const ehFimDeSemana = (diaISO) => { const [a, m, d] = String(diaISO || '').slice(0, 10).split('-').map(Number); if (!a) return false; const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay(); return w === 0 || w === 6; };
export const diaSemLance = (diaISO) => ehFeriado(diaISO) || ehFimDeSemana(diaISO);
