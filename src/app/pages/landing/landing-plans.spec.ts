import { describe, expect, it } from 'vitest';
import { FINE_LOOKUP_PRICE_CENTS, FIRST_SUBSCRIPTION_COUPON, PLAN_PRICES } from './landing-plans';

/**
 * As páginas públicas não leem `GET /v1/billing/plans` (exige autenticação), então estes
 * preços são uma CÓPIA da tabela `plans`. Este spec é o único ponto em que a
 * cópia é confrontada com a migration — `landing-structured-data.spec.ts` deriva
 * de `PLAN_PRICES` e por isso continuaria verde com o catálogo inteiro errado.
 */
describe('PLAN_PRICES', () => {
  it('espelha o estado-alvo de preço da V59, com o PRO da V127', () => {
    // Valores conferidos contra a asserção final da própria migration
    // (V59:479-485), que derruba o boot do backend se o banco divergir.
    expect(PLAN_PRICES.trialMonthly).toBe(0); // V59:479
    expect(PLAN_PRICES.starterMonthly).toBe(79.9); // V59:480
    expect(PLAN_PRICES.starterYearlyTotal).toBe(799); // V59:481
    expect(PLAN_PRICES.proMonthly).toBe(149.9); // V129
    expect(PLAN_PRICES.proYearlyTotal).toBe(1499); // V129
    expect(PLAN_PRICES.scaleMonthly).toBe(299); // V127
    expect(PLAN_PRICES.scaleYearlyTotal).toBe(2990); // V127
    expect(PLAN_PRICES.enterpriseMonthly).toBe(299); // V59:484
    expect(PLAN_PRICES.enterpriseYearlyTotal).toBe(2990); // V59:485
  });

  /** Só o TRIAL concede dias; os planos pagos entram cobrando — V59:333-337. */
  it('mantém o trial em 14 dias', () => {
    expect(PLAN_PRICES.trialDays).toBe(14);
  });

  /**
   * O total anual é TABELADO, não calculado: a fórmula `mensal * 12 * 0,85` batia por
   * coincidência e passou a mentir na V59. Se alguém a reintroduzir, este teste quebra.
   */
  it('não deriva o total anual do mensal', () => {
    expect(PLAN_PRICES.enterpriseYearlyTotal).not.toBe(PLAN_PRICES.enterpriseMonthly * 12 * 0.85);
    expect(PLAN_PRICES.proYearlyTotal).not.toBe(PLAN_PRICES.proMonthly * 12 * 0.8);
  });

  /**
   * O STARTER ocupa a faixa de entrada paga que o PRO ocupava (79,90) e o PRO
   * subiu para 149,90 — V59:31-34. Se os dois voltarem a coincidir, alguém
   * copiou o preço errado de uma família para a outra.
   */
  it('mantém a escada de preço STARTER < PRO < ENTERPRISE', () => {
    expect(PLAN_PRICES.starterMonthly).toBeLessThan(PLAN_PRICES.proMonthly);
    expect(PLAN_PRICES.proMonthly).toBeLessThan(PLAN_PRICES.enterpriseMonthly);
    expect(PLAN_PRICES.starterYearlyTotal).toBeLessThan(PLAN_PRICES.proYearlyTotal);
    expect(PLAN_PRICES.proYearlyTotal).toBeLessThan(PLAN_PRICES.enterpriseYearlyTotal);
  });
});

/** Fontes ligadas na semente da V210 (210 + 190 + 36) mais a margem (100). */
it('a busca de multas custa a soma das fontes mais a margem da V210', () => {
  expect(FINE_LOOKUP_PRICE_CENTS).toBe(210 + 190 + 36 + 100);
});

it('o cupom anunciado é o decidido pelo dono', () => {
  expect(FIRST_SUBSCRIPTION_COUPON).toEqual({ code: 'BEMVINDO50', percentOff: 50 });
});
