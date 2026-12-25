import { describe, expect, it } from 'vitest';
import { BillingSummary, ChargeLine } from '../../types/billing.types';
import {
  chargeRows,
  chargeTotal,
  couponSub,
  finesFact,
  heroBreakdown,
  invoiceItemsSummary,
  listAddsToCards,
  quantityOf,
  totalPending,
} from './billing-charges';

/**
 * O exemplo do canvas MultFaturaCel: Pro R$ 100 + 12 quinzenal + 3 avulsas − R$ 10, nos preços
 * de `SubscriptionExtraCharges.Kind` (backend) que valem a partir da cobrança de 10/02/2027.
 */
const CANVAS_LINES: ChargeLine[] = [
  { kind: 'PLAN', label: 'PRO', quantity: 1, unitCents: 10000, amountCents: 10000 },
  { kind: 'VEHICLE_BONUS', label: 'Bônus de veículos', quantity: 5, unitCents: 0, amountCents: 0 },
  {
    kind: 'FINES_FREQUENCY_BIWEEKLY',
    label: 'x',
    quantity: 12,
    unitCents: 1290,
    amountCents: 15480,
  },
  { kind: 'FINES_MANUAL_LOOKUP', label: 'x', quantity: 3, unitCents: 390, amountCents: 1170 },
  { kind: 'DISCOUNT', label: 'Desconto', quantity: null, unitCents: null, amountCents: -1000 },
];

const summary = (
  lines: ChargeLine[],
  totalCents: number | null,
  over: Record<string, unknown> = {},
  totalReason?: 'NO_NEXT_CHARGE' | 'PREVIEW_FAILED',
): BillingSummary =>
  ({
    state: 'ACTIVE',
    cancelAtPeriodEnd: false,
    plan: {
      code: 'PRO_MONTHLY_STRIPE',
      name: 'PRO',
      period: 'MONTHLY',
      price: 100,
      vehicleLimit: 25,
      contactOnly: false,
    },
    usage: { vehicles: 25, vehicleLimit: 25, bonusVehicles: 5, bonusEndsAt: '2027-03-31' },
    currentPeriodEnd: '2027-02-10T12:00:00',
    whatYouPay: {
      lines,
      totalCents,
      totalReason,
      paidExtras: { available: true, unavailableReason: null },
    },
    ...over,
  }) as unknown as BillingSummary;

const PLAN_ONLY = CANVAS_LINES.slice(0, 2);

describe('cartão "Buscas de multas" (FEAT-0844)', () => {
  const [PLAN, BONUS, BIWEEKLY, MANUAL, DISCOUNT] = CANVAS_LINES;

  it('soma as linhas do servidor e diz se já está na próxima cobrança', () => {
    expect(finesFact(summary([PLAN, MANUAL], 11170))).toEqual({
      cents: 1170,
      text: '3 buscas de R$ 3,90, já na próxima cobrança',
    });
    expect(finesFact(summary([PLAN, BIWEEKLY, MANUAL], 26650))).toEqual({
      cents: 16650,
      text: '15 buscas, já na próxima cobrança',
    });
  });

  it('a prévia falhou: as buscas existem, e quando entram fica a confirmar', () => {
    const one = { ...MANUAL, quantity: 1, amountCents: 390 };
    const failed = (lines: ChargeLine[]) =>
      finesFact(summary(lines, null, {}, 'PREVIEW_FAILED'))?.text;
    expect(failed([PLAN, one])).toBe('1 busca de R$ 3,90, a confirmar');
    expect(failed([PLAN, MANUAL])).toBe('3 buscas de R$ 3,90, a confirmar');
  });

  it('sem total e sem linha de busca o servidor não disse nada: não há zero para mostrar', () => {
    expect(finesFact(summary([PLAN], null, { state: 'PAST_DUE' }, 'NO_NEXT_CHARGE'))).toBeNull();
    expect(finesFact(summary([PLAN], null, { cancelAtPeriodEnd: true }, 'NO_NEXT_CHARGE'))).toBeNull();
    expect(finesFact(summary([PLAN], null, {}, 'PREVIEW_FAILED'))).toBeNull();
  });

  it('nenhuma busca é zero; sem detalhe do servidor não inventa valor', () => {
    expect(finesFact(summary([PLAN], 10000))).toEqual({
      cents: 0,
      text: 'Nenhuma busca para cobrar',
    });
    expect(finesFact({ state: 'ACTIVE' } as unknown as BillingSummary)).toBeNull();
    expect(finesFact(null)).toBeNull();
  });

  it('a lista completa entra quando há algo além de plano e um tipo de busca', () => {
    expect(listAddsToCards(summary([PLAN, MANUAL], 11170))).toBe(false);
    expect(listAddsToCards(summary([PLAN, BIWEEKLY, MANUAL], 26650))).toBe(true);
    expect(listAddsToCards(summary([PLAN, BONUS], 10000))).toBe(true);
    expect(listAddsToCards(summary([PLAN, DISCOUNT], 9000))).toBe(true);
    expect(listAddsToCards(null)).toBe(false);
  });
});

describe('billing-charges (FEAT-0598)', () => {
  it('turns every server line into the canvas copy, in order', () => {
    const rows = chargeRows(summary(CANVAS_LINES, 25650));
    expect(rows.map((r) => [r.title, r.sub, r.amount])).toEqual([
      ['Plano Pro', '25 veículos · mensal', 'R$ 100,00'],
      ['Bônus de 5 veículos', 'Até 31/03/2027', 'Grátis'],
      ['Multas automáticas · Quinzenal', '12 carros conferidos × R$ 12,90', 'R$ 154,80'],
      ['Consultas avulsas', '3 consultas × R$ 3,90', 'R$ 11,70'],
      ['Desconto', null, '− R$ 10,00'],
    ]);
    expect(rows.map((r) => r.link)).toEqual([null, null, '/multas', '/multas', null]);
    expect(rows[1].tone).toBe('free');
    expect(rows[4].tone).toBe('credit');
  });

  it('December usage billed on 10/01/2027 keeps the old biweekly price: the row shows the server unit', () => {
    const rows = chargeRows(
      summary(
        [
          {
            kind: 'FINES_FREQUENCY_BIWEEKLY',
            label: 'x',
            quantity: 12,
            unitCents: 290,
            amountCents: 3480,
          },
        ],
        3480,
        { currentPeriodEnd: '2027-01-10T12:00:00' },
      ),
    );
    expect(rows.map((r) => [r.sub, r.amount])).toEqual([
      ['12 carros conferidos × R$ 2,90', 'R$ 34,80'],
    ]);
  });

  it('weekly and mixed unit prices: no "× unit" when the server cannot give one price', () => {
    const rows = chargeRows(
      summary(
        [
          {
            kind: 'FINES_FREQUENCY_WEEKLY',
            label: null,
            quantity: 1,
            unitCents: null,
            amountCents: 1890,
          },
        ],
        1890,
      ),
    );
    expect(rows[0]).toMatchObject({
      title: 'Multas automáticas · Semanal',
      sub: '1 carro conferido',
    });
  });

  describe('total line, state by state (null total has two meanings)', () => {
    it('ACTIVE with the server total: the number', () => {
      expect(chargeTotal(summary(CANVAS_LINES, 25650))).toEqual({
        amount: 'R$ 256,50',
        label: 'Próxima cobrança · 10/02/2027',
        pending: false,
      });
    });

    it('ACTIVE, not cancelling, extras, null total: "A confirmar" (and the hero mirrors it)', () => {
      const sum = summary(CANVAS_LINES, null);
      expect(chargeTotal(sum)).toEqual({
        amount: 'A confirmar',
        label: 'Próxima cobrança · 10/02/2027',
        pending: true,
      });
      expect(totalPending(sum)).toBe(true);
    });

    it('PREVIEW_FAILED from the server: "A confirmar" even without extras', () => {
      const sum = summary(PLAN_ONLY, null, {}, 'PREVIEW_FAILED');
      expect(chargeTotal(sum)).toMatchObject({ amount: 'A confirmar', pending: true });
      expect(totalPending(sum)).toBe(true);
    });

    it('ACTIVE, no extras, null total: the plan price, the same number as the hero', () => {
      const sum = summary(PLAN_ONLY, null);
      expect(chargeTotal(sum)).toEqual({
        amount: 'R$ 100,00',
        label: 'Próxima cobrança · 10/02/2027',
        pending: false,
      });
      expect(totalPending(sum)).toBe(false);
    });

    it('cancelling: "Sem próxima cobrança · termina em <date>", no amount, never "A confirmar"', () => {
      const sum = summary(CANVAS_LINES, null, { cancelAtPeriodEnd: true });
      expect(chargeTotal(sum)).toEqual({
        amount: null,
        label: 'Sem próxima cobrança · termina em 10/02/2027',
        pending: false,
      });
      expect(totalPending(sum)).toBe(false);
    });

    it('NO_NEXT_CHARGE from the server: no next charge, not "A confirmar"', () => {
      const sum = summary(CANVAS_LINES, null, {}, 'NO_NEXT_CHARGE');
      expect(chargeTotal(sum)).toMatchObject({ amount: null, pending: false });
      expect(chargeTotal(sum)?.label).toContain('Sem próxima cobrança');
      expect(totalPending(sum)).toBe(false);
    });

    it('PAST_DUE and BLOCKED: no total line (the hero shows what is "em aberto")', () => {
      for (const state of ['PAST_DUE', 'BLOCKED']) {
        const sum = summary(CANVAS_LINES, null, { state });
        expect(chargeTotal(sum)).toBeNull();
        expect(totalPending(sum)).toBe(false);
        expect(chargeTotal(summary(CANVAS_LINES, 25650, { state }))).toBeNull();
      }
    });

    it('no lines: no total', () => {
      expect(chargeTotal(summary([], null))).toBeNull();
      expect(chargeTotal(null)).toBeNull();
    });
  });

  it('ADJUSTMENT row and unknown kinds fall back to the server label', () => {
    const rows = chargeRows(
      summary(
        [
          {
            kind: 'ADJUSTMENT',
            label: 'Outros ajustes',
            quantity: null,
            unitCents: null,
            amountCents: 450,
          },
          { kind: 'SOMETHING_NEW', label: null, quantity: null, unitCents: null, amountCents: 100 },
          {
            kind: 'SOMETHING_ELSE',
            label: 'Taxa X',
            quantity: null,
            unitCents: null,
            amountCents: 200,
          },
        ],
        750,
      ),
    );
    expect(rows.map((r) => [r.title, r.amount, r.tone, r.link])).toEqual([
      ['Outros ajustes', 'R$ 4,50', null, null],
      ['Outros ajustes', 'R$ 1,00', null, null],
      ['Taxa X', 'R$ 2,00', null, null],
    ]);
  });

  it('vehicle bonus without a quantity uses the server label', () => {
    const rows = chargeRows(
      summary(
        [
          {
            kind: 'VEHICLE_BONUS',
            label: 'Bônus de veículos',
            quantity: null,
            unitCents: 0,
            amountCents: 0,
          },
        ],
        0,
      ),
    );
    expect(rows[0]).toMatchObject({ title: 'Bônus de veículos', amount: 'Grátis' });
  });

  it('hero math explains the total; nothing when it is just the plan', () => {
    expect(heroBreakdown(summary(CANVAS_LINES, 25650))).toBe(
      'Plano R$ 100,00 + extras R$ 166,50 − desconto R$ 10,00',
    );
    expect(heroBreakdown(summary(PLAN_ONLY, 10000))).toBeNull();
    expect(heroBreakdown(summary(CANVAS_LINES, null))).toBeNull();
  });

  it('hero math names adjustments: "+ ajustes"', () => {
    const lines: ChargeLine[] = [
      CANVAS_LINES[0],
      {
        kind: 'ADJUSTMENT',
        label: 'Outros ajustes',
        quantity: null,
        unitCents: null,
        amountCents: 450,
      },
    ];
    expect(heroBreakdown(summary(lines, 10450))).toBe('Plano R$ 100,00 + ajustes R$ 4,50');
  });

  it('kind nouns are shared: card and invoice sheet say the same thing', () => {
    expect(quantityOf('FINES_FREQUENCY_BIWEEKLY', 10)).toBe('10 carros conferidos');
    expect(quantityOf('FINES_FREQUENCY_WEEKLY', 1)).toBe('1 carro conferido');
    expect(quantityOf('FINES_MANUAL_LOOKUP', 3)).toBe('3 consultas');
    expect(quantityOf('OTHER', 2)).toBe('2 unidades');
  });

  it('invoice items column: "Plano + multas quinzenal + 1 avulsa"', () => {
    expect(
      invoiceItemsSummary([
        { kind: 'PLAN', description: 'Pro', quantity: 1, amountCents: 10000 },
        { kind: 'FINES_FREQUENCY_BIWEEKLY', description: 'x', quantity: 10, amountCents: 12900 },
        { kind: 'FINES_MANUAL_LOOKUP', description: 'x', quantity: 1, amountCents: 390 },
      ]),
    ).toBe('Plano + multas quinzenal + 1 avulsa');
    expect(invoiceItemsSummary([])).toBeNull();
    expect(invoiceItemsSummary(undefined)).toBeNull();
  });
});

describe('couponSub (FEAT-0610)', () => {
  const full = {
    couponCode: 'INDICA10',
    percentOff: 10,
    amountOffCents: null,
    durationInMonths: 3,
    monthsRemaining: 2,
  };

  it('the canvas text when every field comes', () => {
    expect(couponSub(full)).toBe('Cupom INDICA10 · 10% no plano · 2 de 3 meses');
  });

  it('no detail or nothing known: null, the line stays as today', () => {
    expect(couponSub(undefined)).toBeNull();
    expect(couponSub(null)).toBeNull();
    expect(
      couponSub({
        couponCode: null,
        percentOff: null,
        amountOffCents: null,
        durationInMonths: null,
        monthsRemaining: null,
      }),
    ).toBeNull();
  });

  it('no code: "Cupom" alone heads the text', () => {
    expect(couponSub({ ...full, couponCode: null })).toBe('Cupom · 10% no plano · 2 de 3 meses');
  });

  it('fixed amount instead of percent; decimal percent in pt-BR', () => {
    expect(couponSub({ ...full, percentOff: null, amountOffCents: 2000 })).toBe(
      'Cupom INDICA10 · R$ 20,00 no plano · 2 de 3 meses',
    );
    expect(couponSub({ ...full, percentOff: 12.5 })).toBe(
      'Cupom INDICA10 · 12,5% no plano · 2 de 3 meses',
    );
    expect(couponSub({ ...full, percentOff: null })).toBe('Cupom INDICA10 · 2 de 3 meses');
  });

  it('months: forever says "para sempre", once says "uma vez", 1 month is singular', () => {
    const forever = { ...full, durationInMonths: null, monthsRemaining: null };
    expect(couponSub(forever)).toBe('Cupom INDICA10 · 10% no plano · para sempre');
    expect(couponSub({ ...forever, couponCode: null })).toBe('Cupom · 10% no plano · para sempre');
    expect(couponSub({ ...forever, percentOff: null })).toBe('Cupom INDICA10 · para sempre');
    expect(couponSub({ ...forever, monthsRemaining: 1 })).toBe(
      'Cupom INDICA10 · 10% no plano · uma vez',
    );
    expect(couponSub({ ...full, durationInMonths: 1, monthsRemaining: 1 })).toBe(
      'Cupom INDICA10 · 10% no plano · 1 de 1 mês',
    );
    expect(couponSub({ ...full, monthsRemaining: null })).toBe(
      'Cupom INDICA10 · 10% no plano · 3 meses',
    );
  });

  it('used up (0 remaining): the months part drops, on a once and a repeating coupon', () => {
    const once = { ...full, durationInMonths: null, monthsRemaining: 0 };
    expect(couponSub(once)).toBe('Cupom INDICA10 · 10% no plano');
    expect(couponSub({ ...full, monthsRemaining: 0 })).toBe('Cupom INDICA10 · 10% no plano');
  });

  it('chargeRows puts the coupon under the Desconto row only', () => {
    const lines: ChargeLine[] = [CANVAS_LINES[0], { ...CANVAS_LINES[4], discount: full }];
    const rows = chargeRows(summary(lines, 9000));
    expect(rows[0].sub).not.toContain('Cupom');
    expect(rows[1].sub).toBe('Cupom INDICA10 · 10% no plano · 2 de 3 meses');
    expect(rows[1].tone).toBe('credit');
  });
});
