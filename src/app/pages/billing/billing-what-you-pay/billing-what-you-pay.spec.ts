import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { BillingSummary, ChargeLine } from '../../../types/billing.types';
import { BillingWhatYouPay } from './billing-what-you-pay';

const LINES: ChargeLine[] = [
  { kind: 'PLAN', label: 'PRO', quantity: 1, unitCents: 10000, amountCents: 10000 },
  {
    kind: 'FINES_FREQUENCY_BIWEEKLY',
    label: null,
    quantity: 12,
    unitCents: 1290,
    amountCents: 15480,
  },
  { kind: 'DISCOUNT', label: 'Desconto', quantity: null, unitCents: null, amountCents: -1000 },
];

const summary = (
  lines: ChargeLine[],
  totalCents: number | null,
  over: Record<string, unknown> = {},
): BillingSummary =>
  ({
    state: 'ACTIVE',
    cancelAtPeriodEnd: false,
    plan: {
      code: 'PRO',
      name: 'PRO',
      period: 'MONTHLY',
      price: 100,
      vehicleLimit: 25,
      contactOnly: false,
    },
    usage: { vehicles: 3, vehicleLimit: 25 },
    currentPeriodEnd: '2027-02-10T12:00:00',
    whatYouPay: { lines, totalCents, paidExtras: { available: true, unavailableReason: null } },
    ...over,
  }) as unknown as BillingSummary;

describe('BillingWhatYouPay (FEAT-0598)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  const render = (sum: BillingSummary | null) => {
    const fixture = TestBed.createComponent(BillingWhatYouPay);
    fixture.componentRef.setInput('summary', sum);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('lists every line and the next charge total', () => {
    const el = render(summary(LINES, 24480));
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('O que você paga');
    const lines = Array.from(el.querySelectorAll('[data-testid=wyp-line]'));
    expect(lines).toHaveLength(3);
    expect(lines[0].textContent).toContain('Plano Pro');
    expect(lines[2].textContent).toContain('− R$ 10,00');
    expect(el.querySelector('[data-testid=wyp-total]')?.textContent?.trim()).toBe('R$ 244,80');
    expect(el.textContent).toContain('Próxima cobrança · 10/02/2027');
  });

  it('December usage (next charge 10/01/2027): the old biweekly price the server still sends', () => {
    const december: ChargeLine[] = [LINES[0], { ...LINES[1], unitCents: 290, amountCents: 3480 }];
    const el = render(summary(december, 12480, { currentPeriodEnd: '2027-01-10T12:00:00' }));
    expect(el.querySelectorAll('[data-testid=wyp-line]')[1].textContent).toMatch(/R\$\s2,90/);
    expect(el.querySelector('[data-testid=wyp-total]')?.textContent?.trim()).toBe('R$ 124,80');
    expect(el.textContent).toContain('Próxima cobrança · 10/01/2027');
  });

  it('the fines line is a link to the Fines page; the plan line is not', () => {
    const el = render(summary(LINES, 24480));
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('a[data-testid=wyp-line]'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/multas']);
  });

  it('preview failed: "A confirmar", never the plan price', () => {
    const el = render(summary(LINES, null));
    expect(el.querySelector('[data-testid=wyp-total]')?.textContent?.trim()).toBe('A confirmar');
  });

  it('no lines (no plan, partner, older server): the card is not drawn', () => {
    expect(render(summary([], null)).querySelector('[data-testid=what-you-pay]')).toBeNull();
    expect(render(null).querySelector('[data-testid=what-you-pay]')).toBeNull();
  });

  it('cancelling: "Sem próxima cobrança · termina em …" and no amount', () => {
    const el = render(summary(LINES, null, { cancelAtPeriodEnd: true }));
    expect(el.querySelector('[data-testid=wyp-total-label]')?.textContent?.trim()).toBe(
      'Sem próxima cobrança · termina em 10/02/2027',
    );
    expect(el.querySelector('[data-testid=wyp-total]')).toBeNull();
  });

  it('owing (PAST_DUE/BLOCKED): the lines stay, the "Próxima cobrança" line goes', () => {
    for (const state of ['PAST_DUE', 'BLOCKED']) {
      const el = render(summary(LINES, null, { state }));
      expect(el.querySelectorAll('[data-testid=wyp-line]')).toHaveLength(3);
      expect(el.querySelector('[data-testid=wyp-total-label]')).toBeNull();
    }
  });

  it('discount with coupon detail: the line says code, percent and months (FEAT-0610)', () => {
    const withCoupon: ChargeLine[] = [
      LINES[0],
      {
        ...LINES[2],
        discount: {
          couponCode: 'INDICA10',
          percentOff: 10,
          amountOffCents: null,
          durationInMonths: 3,
          monthsRemaining: 2,
        },
      },
    ];
    const el = render(summary(withCoupon, 9000));
    const discount = el.querySelector('[data-kind=DISCOUNT]');
    expect(discount?.querySelector('small')?.textContent?.trim()).toBe(
      'Cupom INDICA10 · 10% no plano · 2 de 3 meses',
    );
    expect(discount?.textContent).toContain('− R$ 10,00');
  });

  it('discount without detail (or all fields null): the line stays as today', () => {
    const empty = {
      couponCode: null,
      percentOff: null,
      amountOffCents: null,
      durationInMonths: null,
      monthsRemaining: null,
    };
    for (const discount of [undefined, null, empty]) {
      const el = render(summary([LINES[0], { ...LINES[2], discount }], 9000));
      const line = el.querySelector('[data-kind=DISCOUNT]');
      expect(line?.querySelector('small')).toBeNull();
      expect(line?.textContent).toContain('Desconto');
    }
  });
});
