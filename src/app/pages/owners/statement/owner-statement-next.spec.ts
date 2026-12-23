import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../../components/core/dock/dock.store';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { OwnerStatement } from './owner-statement';

const WEEK = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-13' };
const PENDING: PeriodStatement = {
  ownerId: 'o1',
  ownerName: 'Olívia Exemplo',
  administratorName: 'Locadora Exemplo',
  documentMasked: '***.***.**X-56',
  pixKeyMasked: 'p***@exemplo.test',
  period: WEEK,
  status: 'PENDING',
  feeType: 'PERCENT',
  feeValue: 1000,
  rentCents: 65000,
  feeCents: 6500,
  reimbursementsCents: 4280,
  deductionsCents: 0,
  adjustmentsCents: 0,
  totalCents: 62780,
  feeRule: 'Porcentagem do aluguel recebido, só sobre o que este repasse liquida.',
  settledLater: false,
  paidOn: null,
  paidAmountCents: null,
  hasReceipt: false,
  markedAt: null,
  markedByName: null,
  cars: [
    {
      vehicleId: 'v1',
      plate: 'TEC0C06',
      brand: 'Chevrolet',
      model: 'Onix',
      status: 'RECEIVED',
      rentLines: [
        { rentalId: 'r1', dueDate: '2026-12-08', paidDate: '2026-12-08', cents: 65000, rentalStartDate: '2026-11-10', weekNumber: 5, carried: false },
      ],
      rentals: [
        { rentalId: 'r1', driverId: 'd1', driverName: 'Carlos Souza', startDate: '2026-11-10', endDate: null, billingFrequency: 'WEEKLY', periodRateCents: 65000, dueWeekday: 'MONDAY' },
      ],
      rentCents: 65000,
      feeType: 'PERCENT',
      feeValue: 1000,
      feeCents: 6500,
      netRentCents: 58500,
      reimbursements: [
        { id: 'rb1', kind: 'TOLL', occurredAt: '2026-12-09T14:32:00', description: 'Pedágio · Itapevi', plaza: 'Itapevi', provider: 'CCR ViaOeste', cents: 1240, hasAttachment: false },
      ],
      reimbursementsCents: 4280,
      expenses: [],
      expensesCents: 0,
      fines: [],
      ownerFinesCents: 0,
      deductionsCents: 0,
      totalCents: 62780,
      nextDueDate: '2026-12-15',
      carriedReimbursements: [
        { id: 'rb0', kind: 'TOLL', occurredAt: '2026-12-02T09:10:00', description: 'Pedágio · Barueri', plaza: 'Barueri', provider: 'CCR ViaOeste', cents: 3040, hasAttachment: true },
      ],
      carriedExpenses: [],
      carriedFines: [],
      carriedNetCents: 3040,
      adjustments: [],
      adjustmentsCents: 0,
    },
  ],
};

const PAID: PeriodStatement = { ...PENDING, status: 'PAID', paidOn: '2026-12-14', paidAmountCents: 60000 };

describe('OwnerStatement no visual novo', () => {
  let print: ReturnType<typeof vi.fn>;
  let photos: ReturnType<typeof vi.fn>;

  function setup(s: PeriodStatement, query: Record<string, string> = {}, receiptUrl = vi.fn(() => of({ url: 'https://x/r.png', expiresInSeconds: 60 }))) {
    TestBed.resetTestingModule();
    photos = vi.fn(() => throwError(() => new Error('sem foto')));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideUiNextOn(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'o1' }), queryParamMap: convertToParamMap({ periodo: WEEK.key, ...query }) } },
        },
        { provide: OwnerPayoutPeriodsService, useValue: { periods: () => of([{ period: WEEK }]), statement: () => of(s), receiptUrl } },
        { provide: OwnerPayoutEditService, useValue: { details: () => throwError(() => new Error('x')) } },
        { provide: OwnerStatementEmailService, useValue: { owner: () => throwError(() => new Error('x')), status: () => throwError(() => new Error('x')) } },
        { provide: VehiclesService, useValue: { getOne: photos } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerStatement);
    fixture.detectChanges();
    return { fixture, navigate, el: fixture.nativeElement as HTMLElement, action: () => TestBed.inject(DockStore).offer() };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
    print = vi.fn();
    vi.stubGlobal('print', print);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('período fechado: o valor do back no topo e marcar como ação da barra', () => {
    const { fixture, el, action } = setup(PENDING);
    expect(text(el.querySelector('[data-payout-hero-value]'))).toBe('R$ 627,80');
    expect(text(el.querySelector('#statement-hero-title'))).toBe('A repassar para Olívia');
    expect(action()?.label()).toBe('Marcar como repassado');
    action()!.run();
    fixture.detectChanges();
    expect(el.querySelector('app-mark-payout-sheet')).toBeTruthy();
  });

  it('período aberto: diz quando dá para marcar e a barra compartilha', () => {
    vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
    const { el, action } = setup(PENDING);
    expect(text(el.querySelector('[data-statement-hero-line]'))).toBe(
      'O período ainda está aberto e o valor pode mudar. A partir de 14/12/2026 você marca como repassado.',
    );
    expect(el.querySelector('[data-statement-hero-mark]')).toBeNull();
    expect(el.querySelector('[data-payout-hero="due"]')).toBeTruthy();
    expect(el.querySelector('[data-payout-hero-check]')).toBeNull();
    expect(action()?.label()).toBe('Compartilhar');
    action()!.run();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('repassado: mostra o valor pago, não o recalculado', () => {
    const { el, action } = setup(PAID);
    expect(text(el.querySelector('[data-payout-hero-value]'))).toBe('R$ 600,00');
    expect(el.querySelector('[data-payout-hero="paid"] [data-payout-hero-check]')).toBeTruthy();
    expect(action()?.label()).toBe('Compartilhar');
  });

  it('itens de um repasse posterior: não oferece marcar', () => {
    const { el, action } = setup({ ...PENDING, settledLater: true });
    expect(el.querySelector('[data-statement-hero-mark]')).toBeNull();
    expect(action()?.label()).toBe('Compartilhar');
  });

  it('?compartilhar=1 abre a impressão uma vez e sai do endereço', () => {
    const { navigate } = setup(PAID, { compartilhar: '1' });
    expect(print).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][1]?.queryParams).toMatchObject({ compartilhar: null });
  });

  it('?compartilhar=1 com comprovante espera o comprovante', () => {
    const url = vi.fn(() => of({ url: 'https://x/r.png', expiresInSeconds: 60 }));
    setup({ ...PAID, hasReceipt: true }, { compartilhar: '1' }, url);
    expect(print).toHaveBeenCalledTimes(1);
    expect(url.mock.invocationCallOrder[0]).toBeLessThan(print.mock.invocationCallOrder[0]);
  });

  it('sem o parâmetro não imprime, e a foto que falha não derruba o extrato', () => {
    const { el } = setup(PENDING);
    expect(print).not.toHaveBeenCalled();
    expect(photos).toHaveBeenCalledWith('v1', { includePhoto: true });
    expect(el.querySelector('app-statement-car app-vehicle-thumb')).toBeTruthy();
  });
});
