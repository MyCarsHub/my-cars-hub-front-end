import { describe, expect, it } from 'vitest';
import { BillingSummary, ChargeLine } from '../../types/billing.types';
import {
  chargeRows,
  chargeTotal,
  hasUnpricedExtras,
  heroBreakdown,
  invoiceItemsSummary,
} from './billing-charges';

/** O exemplo do canvas MultFaturaCel: Pro R$ 100 + 12 quinzenal + 3 avulsas − R$ 10. */
const CANVAS_LINES: ChargeLine[] = [
  { kind: 'PLAN', label: 'PRO', quantity: 1, unitCents: 10000, amountCents: 10000 },
  { kind: 'VEHICLE_BONUS', label: 'Bônus de veículos', quantity: 5, unitCents: 0, amountCents: 0 },
  { kind: 'FINES_FREQUENCY_BIWEEKLY', label: 'x', quantity: 12, unitCents: 290, amountCents: 3480 },
  { kind: 'FINES_MANUAL_LOOKUP', label: 'x', quantity: 3, unitCents: 290, amountCents: 870 },
  { kind: 'DISCOUNT', label: 'Desconto', quantity: null, unitCents: null, amountCents: -1000 },
];

const summary = (lines: ChargeLine[], totalCents: number | null): BillingSummary =>
  ({
    state: 'ACTIVE',
    plan: {
      code: 'PRO_MONTHLY_STRIPE',
      name: 'PRO',
      period: 'MONTHLY',
      price: 100,
      vehicleLimit: 25,
      contactOnly: false,
    },
    usage: { vehicles: 25, vehicleLimit: 25, bonusVehicles: 5, bonusEndsAt: '2027-03-31' },
    currentPeriodEnd: '2027-01-10T12:00:00',
    whatYouPay: { lines, totalCents, paidExtras: { available: true, unavailableReason: null } },
  }) as unknown as BillingSummary;

describe('billing-charges (FEAT-0598)', () => {
  it('turns every server line into the canvas copy, in order', () => {
    const rows = chargeRows(summary(CANVAS_LINES, 13350));
    expect(rows.map((r) => [r.title, r.sub, r.amount])).toEqual([
      ['Plano Pro', '25 veículos · mensal', 'R$ 100,00'],
      ['Bônus de 5 veículos', 'Até 31/03/2027', 'Grátis'],
      ['Multas automáticas · Quinzenal', '12 carros conferidos × R$ 2,90', 'R$ 34,80'],
      ['Consultas avulsas', '3 consultas × R$ 2,90', 'R$ 8,70'],
      ['Desconto', null, '− R$ 10,00'],
    ]);
    expect(rows.map((r) => r.link)).toEqual([null, null, '/multas', '/multas', null]);
    expect(rows[1].tone).toBe('free');
    expect(rows[4].tone).toBe('credit');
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
            amountCents: 390,
          },
        ],
        390,
      ),
    );
    expect(rows[0]).toMatchObject({
      title: 'Multas automáticas · Semanal',
      sub: '1 carro conferido',
    });
  });

  it('total: the server total, or "A confirmar" — never the plan price as a guess', () => {
    expect(chargeTotal(summary(CANVAS_LINES, 13350))).toEqual({
      amount: 'R$ 133,50',
      label: 'Próxima cobrança · 10/01/2027',
      pending: false,
    });
    expect(chargeTotal(summary(CANVAS_LINES, null))).toMatchObject({
      amount: 'A confirmar',
      pending: true,
    });
    expect(chargeTotal(summary([], null))).toBeNull();
  });

  it('hero math explains the total; nothing when it is just the plan', () => {
    expect(heroBreakdown(summary(CANVAS_LINES, 13350))).toBe(
      'Plano R$ 100,00 + extras R$ 43,50 − desconto R$ 10,00',
    );
    expect(heroBreakdown(summary(CANVAS_LINES.slice(0, 2), 10000))).toBeNull();
    expect(heroBreakdown(summary(CANVAS_LINES, null))).toBeNull();
  });

  it('unpriced extras: only when an extra exists and the total did not come', () => {
    expect(hasUnpricedExtras(summary(CANVAS_LINES, null))).toBe(true);
    expect(hasUnpricedExtras(summary(CANVAS_LINES, 13350))).toBe(false);
    expect(hasUnpricedExtras(summary(CANVAS_LINES.slice(0, 2), null))).toBe(false);
  });

  it('invoice items column: "Plano + multas quinzenal + 1 avulsa"', () => {
    expect(
      invoiceItemsSummary([
        { kind: 'PLAN', description: 'Pro', quantity: 1, amountCents: 10000 },
        { kind: 'FINES_FREQUENCY_BIWEEKLY', description: 'x', quantity: 10, amountCents: 2900 },
        { kind: 'FINES_MANUAL_LOOKUP', description: 'x', quantity: 1, amountCents: 290 },
      ]),
    ).toBe('Plano + multas quinzenal + 1 avulsa');
    expect(invoiceItemsSummary([])).toBeNull();
    expect(invoiceItemsSummary(undefined)).toBeNull();
  });
});
