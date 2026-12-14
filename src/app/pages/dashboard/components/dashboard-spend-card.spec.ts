import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from '../../../services/billing.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { SessionService } from '../../../services/session.service';
import { BillingSummary, ChargeLine } from '../../../types/billing.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lookupUsage } from '../../fines/lookup/fine-lookup.testing';
import { DashboardSpendCard } from './dashboard-spend-card';

const LINES: ChargeLine[] = [
  { kind: 'PLAN', label: 'PRO', quantity: 1, unitCents: 10000, amountCents: 10000 },
  {
    kind: 'FINES_FREQUENCY_BIWEEKLY',
    label: null,
    quantity: 12,
    unitCents: 290,
    amountCents: 3480,
  },
  { kind: 'FINES_MANUAL_LOOKUP', label: null, quantity: 3, unitCents: 290, amountCents: 870 },
  { kind: 'DISCOUNT', label: 'Desconto', quantity: null, unitCents: null, amountCents: -1000 },
];

const summary = (lines: ChargeLine[], totalCents: number | null): BillingSummary =>
  ({
    state: 'ACTIVE',
    cancelAtPeriodEnd: false,
    plan: { code: 'PRO', name: 'PRO', period: 'MONTHLY', price: 100, vehicleLimit: 25 },
    usage: { vehicles: 3, vehicleLimit: 25 },
    currentPeriodEnd: '2027-01-10T12:00:00',
    whatYouPay: { lines, totalCents, paidExtras: { available: true, unavailableReason: null } },
  }) as unknown as BillingSummary;

const fail = () => throwError(() => new HttpErrorResponse({ status: 500 }));

describe('DashboardSpendCard (FEAT-0654, canvas "Gastos do mês" 14/12)', () => {
  let loadSummary: ReturnType<typeof vi.fn>;
  let usage: ReturnType<typeof vi.fn>;
  let role = 'OWNER';

  beforeEach(() => {
    loadSummary = vi.fn();
    usage = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BillingService, useValue: { loadSummary } },
        { provide: FineLookupService, useValue: { usage } },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
      ],
    });
  });

  const render = (
    isOwner: boolean | 'DRIVER',
    sum: Observable<BillingSummary | null>,
    use: Observable<FineLookupUsage>,
  ) => {
    loadSummary.mockReturnValue(sum);
    usage.mockReturnValue(use);
    role = isOwner === 'DRIVER' ? 'DRIVER' : isOwner ? 'OWNER' : 'MANAGER';
    const fixture = TestBed.createComponent(DashboardSpendCard);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const text = (el: HTMLElement, sel: string) => el.querySelector(sel)?.textContent?.trim() ?? '';

  it('owner: full card with the Assinatura lines, total, usage and meter', () => {
    const el = render(true, of(summary(LINES, 13350)), of(lookupUsage({ newFines: 2 })));
    expect(text(el, 'h2')).toBe('Você paga ao MyCarsHub');
    expect(text(el, '[data-spend-subtitle]')).toBe('Assinatura e busca de multas de dezembro');
    const lines = el.querySelectorAll('[data-testid=wyp-line]');
    expect(lines).toHaveLength(4);
    expect(lines[0].textContent).toContain('Plano Pro');
    expect(lines[2].textContent).toContain('Consultas avulsas');
    expect(lines[3].textContent).toContain('− R$ 10,00');
    expect(text(el, '[data-testid=wyp-total]')).toBe('R$ 133,50');
    expect(text(el, '[data-testid=wyp-total-label]')).toBe('Próxima cobrança · 10/01/2027');
    expect(text(el, '[data-spend-usage-sub]')).toBe(
      'Buscar agora: R$ 8,70 de R$ 50,00 · 2 multas novas',
    );
    expect(el.querySelector('[data-spend-meter]')?.getAttribute('aria-valuenow')).toBe('17');
    expect(el.querySelector('[data-spend-chip]')).toBeNull();
    expect(el.querySelector('[data-spend-manager]')).toBeNull();
  });

  it('owner near the cap: amber chip only on the usage row', () => {
    const el = render(
      true,
      of(summary(LINES, 16830)),
      of(lookupUsage({ manualSpentCents: 4350, newFines: 4 })),
    );
    expect(text(el, '[data-spend-chip]')).toBe('Perto do limite');
    expect(el.querySelector('[data-spend-meter]')?.getAttribute('aria-valuenow')).toBe('87');
  });

  it('manager: only the count of fines found this month, no money and no billing call', () => {
    const el = render(false, of(summary(LINES, 13350)), of(lookupUsage({ newFines: 2 })));
    expect(loadSummary).not.toHaveBeenCalled();
    expect(el.querySelector('[data-spend-card]')).toBeNull();
    expect(text(el, '[data-spend-manager-text]')).toBe('2 multas encontradas pela busca neste mês');
    expect(el.textContent).not.toContain('R$');
    expect(el.querySelector('[data-spend-manager-row]')?.getAttribute('href')).toBe('/multas');
  });

  it('manager with zero fines says so', () => {
    const el = render(false, of(null), of(lookupUsage({ newFines: 0 })));
    expect(text(el, '[data-spend-manager-text]')).toBe(
      'Nenhuma multa encontrada pela busca neste mês',
    );
  });

  it('no manual lookup this month: no zero one-off line, no R$ 0,00 and no meter', () => {
    const lines: ChargeLine[] = [
      LINES[0],
      { kind: 'FINES_MANUAL_LOOKUP', label: null, quantity: 0, unitCents: 290, amountCents: 0 },
    ];
    const el = render(
      true,
      of(summary(lines, 10000)),
      of(lookupUsage({ manualSpentCents: 0, manualLookups: 0, newFines: 1 })),
    );
    const kinds = Array.from(el.querySelectorAll('[data-testid=wyp-line]')).map((n) =>
      n.getAttribute('data-kind'),
    );
    expect(kinds).toEqual(['PLAN']);
    expect(text(el, '[data-spend-usage-sub]')).toBe('1 multa nova');
    expect(el.textContent).not.toContain('R$ 0,00');
    expect(el.querySelector('[data-spend-meter]')).toBeNull();
  });

  it('owner, summary fails: says so and still links to the details', () => {
    const el = render(true, fail(), of(lookupUsage()));
    expect(el.querySelector('[data-spend-error]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid=wyp-line]')).toHaveLength(0);
    expect(el.querySelector('[data-spend-details]')?.getAttribute('href')).toBe('/billing');
  });

  it('owner, usage fails: card keeps the lines without the usage row', () => {
    const el = render(true, of(summary(LINES, 13350)), fail());
    expect(el.querySelectorAll('[data-testid=wyp-line]')).toHaveLength(4);
    expect(el.querySelector('[data-spend-usage]')).toBeNull();
  });

  it('manager, usage fails: nothing is drawn', () => {
    const el = render(false, of(null), fail());
    expect(el.querySelector('section')).toBeNull();
  });

  it('"Ver detalhes" goes to /billing and fine rows go to /multas', () => {
    const el = render(true, of(summary(LINES, 13350)), of(lookupUsage()));
    expect(el.querySelector('[data-spend-details]')?.getAttribute('href')).toBe('/billing');
    expect(el.querySelector('[data-spend-usage]')?.getAttribute('href')).toBe('/multas');
    expect(el.querySelector('[data-kind=FINES_FREQUENCY_BIWEEKLY]')?.getAttribute('href')).toBe(
      '/multas',
    );
  });

  it('other roles: no request and nothing drawn', () => {
    const el = render('DRIVER', of(null), of(lookupUsage()));
    expect(usage).not.toHaveBeenCalled();
    expect(loadSummary).not.toHaveBeenCalled();
    expect(el.querySelector('section')).toBeNull();
  });

  it('loading: the dashboard skeleton holds the place until both reads answer', () => {
    const sum = new Subject<BillingSummary | null>();
    const use = new Subject<FineLookupUsage>();
    loadSummary.mockReturnValue(sum);
    usage.mockReturnValue(use);
    role = 'OWNER';
    const fixture = TestBed.createComponent(DashboardSpendCard);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-spend-skeleton]')).not.toBeNull();
    expect(el.querySelector('[data-spend-card]')).toBeNull();
    sum.next(summary(LINES, 13350));
    fixture.detectChanges();
    expect(el.querySelector('[data-spend-skeleton]')).not.toBeNull();
    use.next(lookupUsage());
    fixture.detectChanges();
    expect(el.querySelector('[data-spend-skeleton]')).toBeNull();
    expect(el.querySelector('[data-spend-card]')).not.toBeNull();
  });

  it('owner at the cap: red "Limite atingido" chip', () => {
    const el = render(
      true,
      of(summary(LINES, 18000)),
      of(lookupUsage({ manualSpentCents: 4930, newFines: 5 })),
    );
    expect(text(el, '[data-spend-chip]')).toBe('Limite atingido');
    expect(el.querySelector('[data-spend-meter]')?.getAttribute('aria-valuenow')).toBe('99');
  });
});
