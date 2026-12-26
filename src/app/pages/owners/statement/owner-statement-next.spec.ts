import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../../components/core/dock/dock.store';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { OwnerStatement } from './owner-statement';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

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

  function setup(s: PeriodStatement, query: Record<string, string> = {}, receiptUrl = vi.fn(() => of({ url: 'https://x/r.png', expiresInSeconds: 60 })), rows = [{ period: WEEK }]) {
    TestBed.resetTestingModule();
    const read = vi.fn((..._: string[]) => of(s) as Observable<PeriodStatement>);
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
        { provide: OwnerPayoutPeriodsService, useValue: { periods: () => of(rows), statement: read, receiptUrl } },
        { provide: OwnerPayoutEditService, useValue: { details: () => throwError(() => new Error('x')) } },
        { provide: OwnerStatementEmailService, useValue: { owner: () => throwError(() => new Error('x')), status: () => throwError(() => new Error('x')) } },
        { provide: VehiclesService, useValue: { getOne: photos } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerStatement);
    fixture.detectChanges();
    return { fixture, read, el: fixture.nativeElement as HTMLElement, action: () => TestBed.inject(DockStore).offer() };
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
    expect(action()?.quiet?.()).toBe(true);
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

  it('nada recebido: "Mudar datas" segue laranja na barra, com o período aberto ou fechado', () => {
    for (const day of ['2026-12-10', '2026-12-16']) {
      vi.setSystemTime(new Date(`${day}T15:00:00Z`));
      const { action } = setup({ ...PENDING, status: 'NOT_RECEIVED', totalCents: 0 });
      expect(action()?.label()).toBe('Mudar datas');
      expect(action()?.quiet?.()).toBe(false);
    }
  });

  it('quem recebe: CPF ou CNPJ conforme o documento que o back manda', () => {
    const row = (documentMasked: string) => text(setup({ ...PENDING, documentMasked }).el.querySelector('[data-side-document] dt'));
    expect(row('***.***.**X-56')).toBe('CPF');
    expect(row('**.***.***/****-81')).toBe('CNPJ');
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
    // O título e o chip dizem o mesmo.
    expect(text(el.querySelector('[data-statement-chip]'))).toBe('Pago');
    expect(text(el.querySelector('#statement-hero-title'))).toBe('Repassado em outro período');
    expect(el.querySelector('[data-payout-hero="paid"]')).toBeTruthy();
  });

  it('fechado em R$ 0,00: nada a repassar, e marcar fica só nos 3 pontos', () => {
    const { fixture, el, action } = setup({ ...PENDING, totalCents: 0 });
    expect(text(el.querySelector('#statement-hero-title'))).toBe('Nada a repassar para Olívia');
    expect(text(el.querySelector('[data-statement-chip]'))).toBe('Sem repasse');
    expect(el.querySelector('[data-statement-hero-mark]')).toBeNull();
    expect(action()?.label()).toBe('Compartilhar');
    (el.querySelector('[data-page-menu] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (document.querySelector('[data-menu-mark]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-mark-payout-sheet')).toBeTruthy();
  });

  it('num período anterior, um toque volta ao de hoje; no de hoje o botão não existe', () => {
    const NOW = { key: '2026-12-14', frequency: 'WEEKLY' as const, start: '2026-12-14', end: '2026-12-20' };
    const { fixture, el, read } = setup(PENDING, {}, undefined, [{ period: NOW }, { period: WEEK }]);
    const today = () => el.querySelector('[data-period-today]') as HTMLButtonElement | null;
    expect(text(today())).toBe('Voltar para hoje');
    read.mockReturnValue(of({ ...PENDING, period: NOW }));
    today()!.click();
    fixture.detectChanges();
    expect(read).toHaveBeenLastCalledWith('o1', NOW.key);
    expect(today()).toBeNull();
  });

  it('duas leituras do mesmo período: a velha que chega depois não desfaz o repassado', () => {
    const { fixture, el, read } = setup(PENDING);
    const page = fixture.componentInstance as unknown as { open(key: string, soft: boolean): void };
    const [old, now] = [new Subject<PeriodStatement>(), new Subject<PeriodStatement>()];
    read.mockReturnValueOnce(old).mockReturnValueOnce(now);
    page.open(WEEK.key, true);
    page.open(WEEK.key, true);
    now.next(PAID);
    old.next(PENDING);
    fixture.detectChanges();
    expect(text(el.querySelector('[data-statement-chip]'))).toBe('Pago em 14/12');
  });

  it('comprovante de um período que chega depois de trocar de período não aparece no outro', () => {
    const late = new Subject<{ url: string; expiresInSeconds: number }>();
    const { fixture, read } = setup({ ...PAID, hasReceipt: true }, {}, vi.fn(() => late));
    const page = fixture.componentInstance as unknown as { open(key: string, soft: boolean): void; receipt(): unknown; receiptLoading(): boolean };
    read.mockReturnValue(of(PENDING));
    page.open('2026-12-14', false);
    late.next({ url: 'https://x/velho.png', expiresInSeconds: 60 });
    fixture.detectChanges();
    expect(page.receipt()).toBeNull();
    expect(page.receiptLoading()).toBe(false);
  });

  it('?compartilhar=1 não abre a impressão sozinha: quem imprime é o toque', () => {
    setup(PAID, { compartilhar: '1' });
    expect(print).not.toHaveBeenCalled();
  });

  it('sem o parâmetro não imprime, e a foto que falha não derruba o extrato', () => {
    const { el } = setup(PENDING);
    expect(print).not.toHaveBeenCalled();
    expect(photos).toHaveBeenCalledWith('v1', { includePhoto: true, silent: true });
    expect(el.querySelector('app-statement-car app-vehicle-thumb')).toBeTruthy();
  });
});
