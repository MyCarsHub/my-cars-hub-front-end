import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnerReimbursementsService } from '../../../services/owner-reimbursements.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { SessionService } from '../../../services/session.service';
import { CarSince, PayoutDetails } from '../../../types/owner-payout-edit.types';
import { PeriodOwnerRow, PeriodStatement } from '../../../types/owner-period.types';
import { OwnerStatementEmailOwner, StatementEmailSend } from '../../../types/owner-statement-email.types';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { amountField, locked, pickDay } from '../../../components/owner-payouts/payout-sheets.testing';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { VehiclesService } from '../../../services/vehicles.service';
import { OwnerStatement } from './owner-statement';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const WEEK = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-13' };
const PREV = { key: '2026-11-30', frequency: 'WEEKLY' as const, start: '2026-11-30', end: '2026-12-06' };
const NOW = { key: '2026-12-14', frequency: 'WEEKLY' as const, start: '2026-12-14', end: '2026-12-20' };

const PENDING: PeriodStatement = {
  ownerId: 'o1',
  ownerName: 'José Antônio',
  administratorName: 'Karina Frotas',
  documentMasked: '***.***.**X-56',
  pixKeyMasked: 'j***@exemplo.com',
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

const PAID: PeriodStatement = {
  ...PENDING,
  status: 'PAID',
  paidOn: '2026-12-14',
  paidAmountCents: 62780,
  markedAt: '2026-12-14T10:00:00',
  markedByName: 'Karina',
};

const HISTORY: PeriodOwnerRow[] = [NOW, WEEK, PREV].map((period) => ({
  ownerId: 'o1',
  ownerName: 'José Antônio',
  period,
  carCount: 1,
  totalCents: 0,
  status: 'PENDING',
  paidOn: null,
  markedAt: null,
  carriedFromEarlierCents: 0,
}));

const DETAILS: PayoutDetails = {
  period: WEEK,
  datesChosen: false,
  suggested: WEEK,
  nextStart: '2026-12-14',
  markFrom: '2026-12-14',
  leftOut: { payments: 0, totalCents: 0, cars: [] },
  receipt: null,
  changes: [],
};
const TWO_WEEKS = { ...WEEK, end: '2026-12-15' };
const CHOSEN: PayoutDetails = {
  ...DETAILS,
  period: TWO_WEEKS,
  datesChosen: true,
  changes: [
    {
      kind: 'DATES', at: '2026-12-16T10:18:00-03:00', byName: 'Marina Exemplo', byRole: 'OWNER',
      periodStart: '2026-12-07', periodEnd: '2026-12-15', vehicleId: null, plate: null,
      fields: [{ name: 'start', from: '2026-12-07', to: '2026-12-07' }, { name: 'end', from: '2026-12-13', to: '2026-12-15' }],
    },
  ],
};

describe('OwnerStatement', () => {
  let edit: Record<'details' | 'days' | 'previewDates' | 'saveDates' | 'editPaid' | 'carsSince' | 'previewCarSince' | 'saveCarSince', ReturnType<typeof vi.fn>>;
  let svc: Record<'periods' | 'statement' | 'mark' | 'unmark' | 'uploadReceipt' | 'receiptUrl', ReturnType<typeof vi.fn>>;
  let emailOwner: Observable<OwnerStatementEmailOwner>;
  let emailSend: ReturnType<typeof vi.fn>;
  let emailStatus: ReturnType<typeof vi.fn>;
  let toast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> };

  const openMark = (el: HTMLElement) =>
    (el.querySelector('[data-statement-hero-mark]') as HTMLButtonElement).click();
  const hero = (el: HTMLElement) => text(el.querySelector('app-statement-hero'));
  const total = (el: HTMLElement) => text(el.querySelector('[data-payout-hero-value]'));
  const PAID_TITLE = 'Repassado para José';

  /** A folha impressa: o que sai no papel quando a pessoa toca em "Compartilhar". */
  function paper({ fixture, el }: { fixture: ComponentFixture<OwnerStatement>; el: HTMLElement }): HTMLElement {
    vi.spyOn(window, 'print').mockImplementation(() => undefined);
    (fixture.componentInstance as unknown as { share(): void }).share();
    fixture.detectChanges();
    return el.querySelector('.mch-statement') as HTMLElement;
  }

  function setup(
    first: PeriodStatement,
    query: Record<string, string> = { periodo: WEEK.key },
    answer: () => Observable<PeriodStatement> = () => of(first),
  ) {
    TestBed.resetTestingModule();
    toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
    svc = {
      periods: vi.fn().mockReturnValue(of(HISTORY)),
      statement: vi.fn().mockReturnValue(answer()),
      mark: vi.fn().mockReturnValue(of(PAID)),
      unmark: vi.fn().mockReturnValue(of(void 0)),
      uploadReceipt: vi.fn().mockReturnValue(of(PAID)),
      receiptUrl: vi.fn().mockReturnValue(of({ url: 'https://x/r.png?sig=1', expiresInSeconds: 60 })),
    };
    TestBed.configureTestingModule({
      imports: [OwnerStatement],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        provideUiNextOn(),
        { provide: VehiclesService, useValue: { getOne: () => NEVER } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'o1' }),
              queryParamMap: convertToParamMap(query),
            },
          },
        },
        { provide: OwnerPayoutPeriodsService, useValue: svc },
        { provide: OwnerPayoutEditService, useValue: edit },
        { provide: OwnerReimbursementsService, useValue: { remove: vi.fn().mockReturnValue(of(void 0)) } },
        { provide: NotificationService, useValue: toast },
        { provide: SessionService, useValue: { getItem: () => 'Locadora Teste', getCompanyRoleFromToken: () => 'OWNER' } },
        { provide: OwnerStatementEmailService, useValue: { owner: () => emailOwner, send: emailSend, status: emailStatus } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerStatement);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
    emailOwner = of({ companyEnabled: true, hasEmail: true, optedOut: false });
    edit = {
      details: vi.fn().mockReturnValue(of(DETAILS)),
      days: vi.fn().mockReturnValue(of({ paid: [], rentDays: [] })),
      previewDates: vi.fn().mockReturnValue(NEVER),
      saveDates: vi.fn(),
      editPaid: vi.fn(),
      carsSince: vi.fn(),
      previewCarSince: vi.fn().mockReturnValue(NEVER),
      saveCarSince: vi.fn(),
    };
    emailSend = vi.fn();
    emailStatus = vi.fn().mockReturnValue(of({ period: WEEK.key, status: 'NONE', sentAt: null, attempts: 0 }));
  });
  afterEach(() => {
    window.dispatchEvent(new Event('afterprint'));
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('a folha impressa segue o molde da administradora, com a conta do resumo', () => {
    const page = setup(PENDING);
    expect(text(page.el.querySelector('[data-statement-chip]'))).toBe('A repassar');
    const el = paper(page);
    expect(svc.statement).toHaveBeenCalledWith('o1', WEEK.key);
    expect(text(el.querySelector('[data-statement-admin]'))).toBe('Karina Frotas');
    expect(text(el.querySelector('[data-statement-doc-period]'))).toBe('5ª semana · 07/12 a 13/12');
    expect(text(el.querySelector('[data-rent-line]'))).toContain('Aluguel da 5ª semana');
    expect(text(el.querySelector('[data-fee-line]'))).toContain('Taxa de administração (10%)');
    expect(text(el.querySelector('[data-fee-line]'))).toContain('− R$ 65,00');
    expect(text(el.querySelector('[data-net-line]'))).toContain('R$ 585,00');
    expect(text(el.querySelector('[data-summary-line="rent"]'))).toContain('R$ 650,00');
    expect(text(el.querySelector('[data-summary-line="fee"]'))).toContain('− R$ 65,00');
    expect(text(el.querySelector('[data-summary-line="reimbursements"]'))).toContain('+ R$ 42,80');
    expect(el.querySelector('[data-summary-line="deductions"]')).toBeNull();
    expect(text(el.querySelector('[data-total-value]'))).toBe('R$ 627,80');
    expect(text(el.querySelector('[data-statement-total]'))).toContain('Total a repassar');
    expect(text(el.querySelector('[data-statement-total]'))).toContain('15/12/2026');
    expect(text(el)).toContain('De períodos anteriores');
    expect(text(el.querySelector('[data-carried-net]'))).toContain('+ R$ 30,40');
    expect(el.querySelectorAll('[data-rb-row]').length).toBe(2);
    expect(el.querySelector('[data-paid-seal]')).toBeNull();
    expect(el.querySelector('[data-owner-since]')).toBeNull();
  });

  it('navega pelos períodos do histórico do proprietário', () => {
    const { fixture, el } = setup(PENDING);
    const next = el.querySelector('[data-period-next]') as HTMLButtonElement;
    const prev = el.querySelector('[data-period-prev]') as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    prev.click();
    fixture.detectChanges();
    expect(svc.statement).toHaveBeenLastCalledWith('o1', PREV.key);
    expect((el.querySelector('[data-period-prev]') as HTMLButtonElement).disabled).toBe(true);
    (el.querySelector('[data-period-next]') as HTMLButtonElement).click();
    (el.querySelector('[data-period-next]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.statement).toHaveBeenLastCalledWith('o1', NOW.key);
    expect((el.querySelector('[data-period-next]') as HTMLButtonElement).disabled).toBe(true);
    expect(el.querySelector('[data-period-today]')).toBeNull();
  });

  it('?periodo= fora da lista: pergunta ao extrato; só a recusa dele diz "Período não encontrado"', () => {
    const { el } = setup(PENDING, { periodo: '2026-12-08' }, () =>
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Período inválido' } })),
    );
    expect(svc.statement).toHaveBeenCalledWith('o1', '2026-12-08');
    expect(text(el)).toContain('Período não encontrado');
  });

  it('período salvo que a lista não trouxe: abre e as setas continuam vivas', () => {
    const chosen = { ...WEEK, key: '2026-12-08', start: '2026-12-08' };
    const { fixture, el } = setup({ ...PENDING, period: chosen }, { periodo: chosen.key });
    expect(total(el)).toBe('R$ 627,80');
    expect((el.querySelector('[data-period-next]') as HTMLButtonElement).disabled).toBe(false);
    (el.querySelector('[data-period-prev]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.statement).toHaveBeenLastCalledWith('o1', WEEK.key);
  });

  it('desfazer: recarrega os períodos e abre o que contém aquele dia', () => {
    const chosen = { ...WEEK, key: '2026-12-09', start: '2026-12-09' };
    const { fixture, el } = setup({ ...PAID, period: chosen }, { periodo: chosen.key });
    svc.periods.mockClear();
    svc.statement.mockReturnValue(of(PENDING));
    (el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-menu-undo]') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.debugElement
      .queryAll(By.directive(ConfirmDialog))
      .find((d) => d.componentInstance.title() === 'Desfazer repasse')!
      .componentInstance.confirmed.emit();
    fixture.detectChanges();
    expect(svc.unmark).toHaveBeenCalledWith('o1', chosen.key);
    expect(svc.periods).toHaveBeenCalledTimes(1);
    expect(svc.statement).toHaveBeenLastCalledWith('o1', WEEK.key);
    expect(el.querySelector('app-alert-banner')).toBeNull();
    expect(text(el.querySelector('[data-statement-chip]'))).toBe('A repassar');
  });

  it('sem período na URL abre o corrente; o antigo ?mes= que não é desta frequência também', () => {
    setup(PENDING, { mes: '2026-12' });
    expect(svc.statement).toHaveBeenCalledWith('o1', NOW.key);
  });

  it('marcar como repassado: valor, dia e o selo de repasse realizado', () => {
    const { fixture, el } = setup(PENDING);
    svc.statement.mockReturnValue(of(PAID));
    openMark(el);
    fixture.detectChanges();
    const amount = amountField();
    expect(amount.value).toBe('627,80');
    pickDay('2026-12-14', () => fixture.detectChanges());
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.mark).toHaveBeenCalledWith('o1', WEEK.key, { paidOn: '2026-12-14', amountCents: 62780, end: WEEK.end, expectedTotalCents: 62780 });
    expect(svc.uploadReceipt).not.toHaveBeenCalled();
    expect(svc.statement).toHaveBeenLastCalledWith('o1', WEEK.key);
    fixture.detectChanges();
    expect(hero(el)).toContain(PAID_TITLE);
    expect(hero(el)).toContain('14/12/2026');
    const sheet = paper({ fixture, el });
    expect(text(sheet.querySelector('[data-paid-seal]'))).toBe('Repasse realizado14/12/2026');
  });

  it('outra pessoa marcou primeiro (o back devolve a marca dela): sem sucesso e sem trocar o comprovante', () => {
    for (const other of [{ paidAmountCents: 60000, paidOn: '2026-12-16' }, { paidOn: '2026-12-15' }]) {
      const { fixture, el } = setup(PENDING);
      const theirs = { ...PAID, ...other };
      svc.mark.mockReturnValue(of(theirs));
      openMark(el);
      fixture.detectChanges();
      const picker = el.querySelector('app-mark-payout-sheet [data-attachment-input]') as HTMLInputElement;
      Object.defineProperty(picker, 'files', { value: [new File(['x'], 'pix.pdf', { type: 'application/pdf' })] });
      picker.dispatchEvent(new Event('change'));
      svc.statement.mockReturnValue(of(theirs));
      (el.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(svc.mark).toHaveBeenCalledTimes(1);
      expect(toast.warning).toHaveBeenCalledTimes(1);
      expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Alguém já marcou este repasse como feito, com Pix em'));
      expect(toast.success).not.toHaveBeenCalled();
      expect(svc.uploadReceipt).not.toHaveBeenCalled();
      expect(hero(el)).toContain(PAID_TITLE);
    }
  });

  /** Abre a folha de marcar e escolhe um comprovante. */
  function openWithReceipt() {
    const r = setup(PENDING);
    openMark(r.el);
    r.fixture.detectChanges();
    const picker = r.el.querySelector('app-mark-payout-sheet [data-attachment-input]') as HTMLInputElement;
    const file = new File(['x'], 'pix.pdf', { type: 'application/pdf' });
    Object.defineProperty(picker, 'files', { value: [file] });
    picker.dispatchEvent(new Event('change'));
    r.fixture.detectChanges();
    return { ...r, file };
  }

  it('o repasse já veio com comprovante: não troca o que está lá e avisa', () => {
    const { fixture, el } = openWithReceipt();
    const theirs = { ...PAID, paidOn: '2026-12-16', hasReceipt: true };
    svc.mark.mockReturnValue(of(theirs));
    svc.statement.mockReturnValue(of(theirs));
    (el.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.uploadReceipt).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(
      'Este repasse já estava marcado e com comprovante. O arquivo que você escolheu não foi enviado: para trocar, use os 3 pontos do extrato.',
    );
    // A folha sai com a animação dela; a página atrás já mostra o repasse feito.
    expect(hero(el)).toContain(PAID_TITLE);
  });

  it('o total mudou (409): fica a folha, com o motivo, o total novo, o dia e o comprovante; o segundo toque marca', () => {
    const { fixture, el, file } = openWithReceipt();
    pickDay('2026-12-14', () => fixture.detectChanges());
    const message = 'O total deste repasse mudou: agora é R$ 1.170,00. Confira o valor antes de marcar.';
    svc.mark.mockReturnValueOnce(
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { message, fieldErrors: { expectedTotalCents: message } } }),
      ),
    );
    svc.statement.mockReturnValue(of({ ...PENDING, totalCents: 117000 }));
    (el.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.uploadReceipt).not.toHaveBeenCalled();
    expect(text(el.querySelector('[data-mark-server-error]'))).toContain(message);
    expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 1.170,00');
    expect(amountField().value).toBe('1.170,00');
    svc.mark.mockReturnValue(of({ ...PAID, totalCents: 117000, paidAmountCents: 117000 }));
    (el.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.mark).toHaveBeenLastCalledWith('o1', WEEK.key, {
      paidOn: '2026-12-14', amountCents: 117000, end: WEEK.end, expectedTotalCents: 117000,
    });
    expect(svc.uploadReceipt).toHaveBeenCalledWith('o1', WEEK.key, file);
  });

  it('marcar: dois toques seguidos, e o Enter, marcam uma vez só', () => {
    const { fixture, el } = setup(PENDING);
    const reply = new Subject<PeriodStatement>();
    svc.mark.mockReturnValue(reply);
    openMark(el);
    fixture.detectChanges();
    const confirm = el.querySelector('[data-mark-confirm]') as HTMLButtonElement;
    confirm.click();
    fixture.detectChanges();
    confirm.click();
    el.querySelector('#mark-payout-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    reply.next({ ...PAID, paidOn: '2026-12-16' });
    fixture.detectChanges();
    confirm.click();
    expect(svc.mark).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('marcar recusa valor vazio sem chamar o back', () => {
    const { fixture, el } = setup(PENDING);
    openMark(el);
    fixture.detectChanges();
    const amount = amountField();
    amount.value = '';
    amount.dispatchEvent(new Event('input'));
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.mark).not.toHaveBeenCalled();
    const amountNote = document.getElementById(amount.getAttribute('aria-describedby') ?? '');
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(text(amountNote)).toBe('Informe o valor repassado.');
  });

  it('período repassado: reembolsos travados, comprovante à mostra', () => {
    const page = setup({ ...PAID, hasReceipt: true });
    const { el } = page;
    expect(el.querySelector('[data-car-add-reimbursement]')).toBeNull();
    expect(svc.receiptUrl).toHaveBeenCalledWith('o1', WEEK.key);
    expect(el.querySelector('app-statement-side [data-receipt] a')?.getAttribute('href')).toBe('https://x/r.png?sig=1');
    const sheet = paper(page);
    expect(text(sheet.querySelector('[data-statement-locked]'))).toContain('congelados');
    expect(sheet.querySelector('[data-receipt] img')?.getAttribute('src')).toBe('https://x/r.png?sig=1');
    expect(text(sheet.querySelector('[data-statement-total]'))).toContain('Total repassado');
  });

  it('comprovante de um período que chega depois de trocar de período não aparece no outro', () => {
    const late = new Subject<{ url: string; expiresInSeconds: number }>();
    const { fixture } = setup(PENDING);
    const page = fixture.componentInstance as unknown as { open(key: string, soft: boolean): void; receipt(): unknown; receiptLoading(): boolean };
    svc.statement.mockReturnValue(of({ ...PAID, hasReceipt: true }));
    svc.receiptUrl.mockReturnValue(late);
    page.open(WEEK.key, true);
    expect(page.receiptLoading()).toBe(true);
    svc.statement.mockReturnValue(of(PENDING));
    page.open(NOW.key, false);
    late.next({ url: 'https://x/velho.png', expiresInSeconds: 60 });
    fixture.detectChanges();
    expect(page.receipt()).toBeNull();
    expect(page.receiptLoading()).toBe(false);
  });

  it('período ainda aberto: não marca, diz a partir de quando', () => {
    const page = setup({ ...PENDING, period: NOW }, { periodo: NOW.key });
    expect(page.el.querySelector('[data-statement-hero-mark]')).toBeNull();
    expect(text(page.el.querySelector('[data-statement-hero-line]'))).toContain('A partir de 21/12/2026');
    const sheet = paper(page);
    expect(sheet.querySelector('[data-statement-mark]')).toBeNull();
    expect(text(sheet.querySelector('[data-mark-later]'))).toContain('a partir de 21/12/2026');
  });

  it('contrato como na prestação de contas: locatário, início e aluguel com vencimento', () => {
    const el = paper(setup(PENDING));
    expect(text(el.querySelector('[data-rental-driver]'))).toBe('Carlos Souza');
    expect(text(el.querySelector('[data-rental-start]'))).toBe('10/11/2026');
    expect(text(el.querySelector('[data-rental-terms]'))).toBe('R$ 650,00 por semana (vencimento às segundas)');
  });

  it('aluguel recebido de período anterior aparece em "De períodos anteriores"', () => {
    const car = PENDING.cars[0];
    const carried = { ...car.rentLines[0], dueDate: '2026-12-01', weekNumber: 4, carried: true };
    const page = setup({ ...PENDING, cars: [{ ...car, rentLines: [...car.rentLines, carried] }] });
    expect(text(page.el.querySelector('[data-statement-screen] [data-rent-carried]'))).toContain('Semana 4');
    const el = paper(page);
    expect(el.querySelectorAll('[data-rent-line]').length).toBe(2);
    expect(text(el.querySelector('[data-rent-carried]'))).toContain('Aluguel da 4ª semana');
  });

  it('período passado, sem marca e vazio: itens incluídos em repasse posterior', () => {
    const car = {
      ...PENDING.cars[0],
      status: 'NOT_RECEIVED' as const,
      rentLines: [],
      reimbursements: [],
      carriedReimbursements: [],
      rentCents: 0,
      feeCents: 0,
      netRentCents: 0,
      reimbursementsCents: 0,
      carriedNetCents: 0,
      totalCents: 0,
    };
    const empty = { ...PENDING, status: 'NOT_RECEIVED' as const, rentCents: 0, feeCents: 0, reimbursementsCents: 0, totalCents: 0, cars: [car] };
    const { el: plain } = setup(empty);
    expect(plain.querySelector('[data-settled-later]')).toBeNull();
    const { el } = setup({ ...empty, settledLater: true });
    expect(text(el.querySelector('[data-settled-later]'))).toBe('Itens incluídos em repasse posterior.');
    expect(text(el)).not.toContain('Nenhum aluguel recebido neste período');
  });

  it('regra da taxa sob a taxa e ajustes de itens já repassados', () => {
    const car = {
      ...PENDING.cars[0],
      adjustments: [
        { refType: 'REIMBURSEMENT', refId: 'rb9', description: 'Ajuste de item já repassado', day: '2026-12-07', cents: -1240 },
        { refType: 'MAINTENANCE', refId: 'mt1', description: 'Ajuste de item já repassado', day: '2026-12-07', cents: 0 },
      ],
      adjustmentsCents: -1240,
    };
    const el = paper(setup({ ...PENDING, adjustmentsCents: -1240, totalCents: 61540, cars: [car] }));
    // `item_type` do back (V206): manutenção é MAINTENANCE, não COST.
    expect(text(el.querySelectorAll('[data-adjustment]')[1])).toContain('Manutenção já repassada');
    expect(text(el.querySelector('[data-fee-rule]'))).toContain('Porcentagem do aluguel recebido');
    expect(text(el.querySelector('[data-adjustment]'))).toContain('Reembolso já repassado');
    expect(text(el.querySelector('[data-adjustment]'))).toContain('07/12');
    expect(text(el.querySelector('[data-adjustment]'))).toContain('− R$ 12,40');
    expect(text(el.querySelector('[data-summary-line="adjustments"]'))).toContain('− R$ 12,40');
  });

  it('nada recebido: sem botão de marcar, com a explicação', () => {
    const page = setup({ ...PENDING, status: 'NOT_RECEIVED' });
    expect(page.el.querySelector('[data-statement-hero-mark]')).toBeNull();
    const sheet = paper(page);
    expect(sheet.querySelector('[data-statement-mark]')).toBeNull();
    expect(text(sheet.querySelector('[data-not-received]'))).toContain('não há repasse');
  });

  it('carro que mudou de dono no período: a linha do corte', () => {
    const car = { ...PENDING.cars[0], ownerSince: '2026-12-10' };
    const { el } = setup({ ...PENDING, cars: [car] });
    expect(text(el.querySelector('[data-owner-since]'))).toBe(
      'Pagamentos antes de 10/12 (quando o carro passou para este proprietário) não entram no repasse',
    );
  });

  it('taxa fixa sem aluguel: a taxa aparece e o total negativo fica negativo', () => {
    const car = {
      ...PENDING.cars[0],
      status: 'NOT_RECEIVED' as const,
      rentLines: [],
      rentals: [],
      reimbursements: [],
      carriedReimbursements: [],
      feeType: 'FIXED_PER_CAR_PER_MONTH',
      feeValue: 5000,
      rentCents: 0,
      feeCents: 5000,
      netRentCents: -5000,
      reimbursementsCents: 0,
      carriedNetCents: 0,
      totalCents: -5000,
      nextDueDate: null,
    };
    const fixed: PeriodStatement = {
      ...PENDING,
      feeType: 'FIXED_PER_CAR_PER_MONTH',
      feeValue: 5000,
      rentCents: 0,
      feeCents: 5000,
      reimbursementsCents: 0,
      totalCents: -5000,
      cars: [car],
    };
    const page = setup(fixed);
    const { fixture } = page;
    const el = paper(page);
    expect(text(el.querySelector('[data-car-chip]'))).toBe('Sem aluguel');
    expect(text(el.querySelector('[data-fee-line]'))).toContain('− R$ 50,00');
    expect(text(el.querySelector('[data-fee-no-rent]'))).toContain('cobrada mesmo sem aluguel');
    expect(text(el.querySelector('[data-fee-only]'))).toContain('taxa fixa de administração de R$ 50,00');
    expect(text(el.querySelector('[data-total-value]'))).toBe('-R$ 50,00');
    expect(text(el.querySelector('[data-statement-total]'))).toContain('Total do período');
    expect(el.querySelector('[data-negative-total]')).not.toBeNull();
    // Marcar abre a folha com o total mostrado; sem campo de valor, o back grava esse total.
    openMark(page.el);
    fixture.detectChanges();
    expect(text(document.querySelector('[data-mark-total]'))).toBe('-R$ 50,00');
    expect(document.querySelector('[data-amount-box]')).toBeNull();
    expect(document.querySelector('[data-mark-negative]')).not.toBeNull();
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.mark).toHaveBeenCalledWith('o1', WEEK.key, { paidOn: '2026-12-16', amountCents: null, end: WEEK.end, expectedTotalCents: -5000 });
  });

  it.each([0, 502])('desfazer sem resposta (%i): pode ter sido desfeito, e o repasse é lido de novo', (status) => {
    const { fixture, el } = setup(PAID);
    svc.unmark.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    const reads = svc.statement.mock.calls.length;
    (el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-menu-undo]') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.debugElement
      .queryAll(By.directive(ConfirmDialog))
      .find((d) => d.componentInstance.title() === 'Desfazer repasse')!
      .componentInstance.confirmed.emit();
    fixture.detectChanges();
    expect(text(el.querySelector('[data-undo-error]'))).toContain('O repasse pode ter sido desfeito');
    expect(text(el)).not.toContain('Não foi possível desfazer');
    expect(svc.statement.mock.calls.length).toBe(reads + 1);
  });

  it('desfazer recusado (409): a mensagem do back fica na página, palavra por palavra', () => {
    const message =
      'Um item deste período foi editado ou apagado depois do repasse e o ajuste já foi repassado em um período posterior. Desfaça primeiro o repasse de 14/12 a 20/12.';
    const { fixture, el } = setup(PAID);
    svc.unmark.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message, fieldErrors: { period: message } } })),
    );
    (el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-menu-undo]') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.debugElement
      .queryAll(By.directive(ConfirmDialog))
      .find((d) => d.componentInstance.title() === 'Desfazer repasse')!
      .componentInstance.confirmed.emit();
    fixture.detectChanges();
    expect(svc.unmark).toHaveBeenCalledWith('o1', WEEK.key);
    expect(text(el.querySelector('[data-undo-error]'))).toContain(message);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('marcar recusado (409): a mensagem fica na folha, o extrato vem de novo e confirma outra vez', () => {
    const { fixture, el } = setup(PENDING);
    svc.mark.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'As datas deste repasse mudaram.' } })),
    );
    openMark(el);
    fixture.detectChanges();
    svc.statement.mockReturnValue(of({ ...PENDING, period: { ...WEEK, end: '2026-12-15' }, totalCents: 90000 }));
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text(document.querySelector('app-mark-payout-sheet app-alert-banner'))).toContain('As datas deste repasse mudaram.');
    expect(text(document.querySelector('[data-mark-period]'))).toContain('07/12 a 15/12');
    expect(amountField().value).toBe('900,00');
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    expect(svc.mark).toHaveBeenLastCalledWith('o1', WEEK.key, { paidOn: '2026-12-16', amountCents: 90000, end: '2026-12-15', expectedTotalCents: 90000 });
  });

  describe('marcar recusado (409) e o repasse lido de novo', () => {
    function conflict(reply: Observable<PeriodStatement>, typed?: string) {
      const r = setup(PENDING);
      openMark(r.el);
      r.fixture.detectChanges();
      if (typed) {
        const amount = amountField();
        amount.value = typed;
        amount.dispatchEvent(new Event('input'));
        r.fixture.detectChanges();
      }
      svc.mark.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'As datas deste repasse mudaram.' } })),
      );
      svc.statement.mockReturnValue(reply);
      (r.el.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
      r.fixture.detectChanges();
      return r;
    }

    it('valor digitado: fica, com o total novo ao lado, e só confirma depois da leitura', () => {
      const reply = new Subject<PeriodStatement>();
      const { fixture, el } = conflict(reply, '600,00');
      const confirm = el.querySelector('[data-mark-confirm]') as HTMLButtonElement;
      expect(locked(confirm)).toBe(true);
      reply.next({ ...PENDING, period: { ...WEEK, end: '2026-12-15' }, totalCents: 90000 });
      fixture.detectChanges();
      expect(locked(confirm)).toBe(false);
      expect(amountField().value).toBe('600,00');
      expect(text(el.querySelector('[data-mark-hint]'))).toContain('O total agora é R$ 900,00.');
      confirm.click();
      expect(svc.mark).toHaveBeenLastCalledWith('o1', WEEK.key, { paidOn: '2026-12-16', amountCents: 60000, end: '2026-12-15', expectedTotalCents: 90000 });
    });

    it('já marcado por outra pessoa: fecha a folha e diz isso, sem o aviso de sucesso', () => {
      const { el } = conflict(of(PAID));
      expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(toast.warning).toHaveBeenCalledWith(
        'Alguém já marcou este repasse como feito, com Pix em 14/12. Nada foi marcado agora.',
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(hero(el)).toContain(PAID_TITLE);
    });

    it('não deu para ler: a folha sai e o motivo fica na página', () => {
      const { el } = conflict(throwError(() => new HttpErrorResponse({ status: 404, error: { message: 'Sumiu.' } })));
      expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(text(el.querySelector('app-alert-banner'))).toContain('Sumiu.');
    });
  });

  it('?periodo= que não é data: não vai para a API; abre o período atual', () => {
    for (const periodo of ['../../me', '2026-13', '2026-12-7', 'abc']) {
      setup(PENDING, { periodo });
      expect(svc.statement).toHaveBeenCalledTimes(1);
      expect(svc.statement).toHaveBeenCalledWith('o1', NOW.key);
    }
    setup(PENDING, { periodo: '2026-11' });
    expect(svc.statement).toHaveBeenCalledWith('o1', '2026-11');
  });

  it('Compartilhar imprime a folha clara e volta ao normal depois', () => {
    const { fixture, el } = setup(PENDING);
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    (el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (document.querySelector('[data-menu-share]') as HTMLButtonElement).click();
    expect(print).toHaveBeenCalled();
    expect(document.body.classList.contains('mch-printing')).toBe(true);
    expect(el.querySelector('.mch-statement')?.classList.contains('theme-paper')).toBe(true);
    expect(document.title).toBe('Prestacao_Contas_Jose_Antonio_07-12_a_13-12');
    window.dispatchEvent(new Event('afterprint'));
    fixture.detectChanges();
    expect(document.body.classList.contains('mch-printing')).toBe(false);
    expect(el.querySelector('.mch-statement')).toBeNull();
  });

  describe('repasse editável', () => {
    const tap = (fixture: { detectChanges: () => void }, sel: string) => {
      (document.querySelector(sel) as HTMLElement).click();
      fixture.detectChanges();
    };
    const menu = (fixture: { detectChanges: () => void }, sel: string) => {
      tap(fixture, 'button[aria-haspopup="menu"]');
      tap(fixture, sel);
    };

    it('mudar datas: o extrato mostra as novas, a URL segue a chave nova e o seletor vem de novo', () => {
      const saved = { ...PENDING, period: { ...WEEK, key: '2026-12-08', start: '2026-12-08' }, totalCents: 99900 };
      edit.saveDates.mockReturnValue(of(saved));
      const { fixture, el } = setup(PENDING);
      svc.statement.mockReturnValue(of(saved));
      menu(fixture, '[data-menu-dates]');
      svc.periods.mockClear();
      tap(fixture, '[data-day="2026-12-08"]');
      tap(fixture, '[data-sheet-save]');
      expect(edit.saveDates).toHaveBeenCalledWith('o1', WEEK.key, { start: '2026-12-08', end: '2026-12-13' });
      expect(svc.periods).toHaveBeenCalledTimes(1);
      expect(svc.statement).toHaveBeenLastCalledWith('o1', '2026-12-08');
      expect(total(el)).toBe('R$ 999,00');
      expect(TestBed.inject(Router).navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { periodo: '2026-12-08', mes: null } }),
      );
      expect(toast.success).toHaveBeenCalledWith('Datas salvas. O repasse agora é de 08/12 a 13/12.');
    });

    it('"Mudar datas" abre pelo título, por "nada recebido" e pela folha de marcar; repassado, não', () => {
      const { fixture, el } = setup(PENDING);
      expect(el.querySelector('[data-period-edit]')?.getAttribute('aria-label')).toContain('mudar datas');
      tap(fixture, '[data-period-edit]');
      expect(el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();

      const marking = setup(PENDING);
      tap(marking.fixture, '[data-statement-hero-mark]');
      expect(text(document.querySelector('[data-mark-period]'))).toContain('07/12 a 13/12');
      tap(marking.fixture, '[data-mark-change-dates]');
      expect(marking.el.querySelector('app-mark-payout-sheet')).toBeNull();
      expect(marking.el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();

      const nothing = setup({ ...PENDING, status: 'NOT_RECEIVED', rentCents: 0, totalCents: 0 });
      tap(nothing.fixture, '[data-not-received-dates]');
      expect(nothing.el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();

      expect(setup(PAID).el.querySelector('[data-period-edit]')).toBeNull();
    });

    it('datas escolhidas: o título é o intervalo e a linha diz quem mudou, fora da folha impressa', () => {
      edit.details.mockReturnValue(of(CHOSEN));
      const page = setup({ ...PENDING, period: TWO_WEEKS });
      const { el } = page;
      expect(text(el.querySelector('[data-period-title]'))).toBe('07/12 a 15/12');
      expect(text(el.querySelector('[data-dates-changed]'))).toBe(
        'Marina Exemplo, Dono, mudou as datas hoje às 10h18. Antes: 07/12 a 13/12.',
      );
      expect(text(el.querySelector('[data-trail-row]'))).toContain('Marina Exemplo mudou as datas');
      expect(paper(page).querySelector('[data-dates-changed], [data-payout-trail]')).toBeNull();
    });

    it('ficou de fora: diz quanto e por quê, e "Incluir" abre a data do carro', () => {
      const leftOut = {
        payments: 3, totalCents: 195000,
        cars: [{ vehicleId: 'v1', plate: 'TEC0C06', model: 'Onix', since: '2026-12-22', payments: 3, totalCents: 195000 }],
      };
      edit.details.mockReturnValue(of({ ...DETAILS, leftOut }));
      const car: CarSince = {
        vehicleId: 'v1', plate: 'TEC0C06', brand: 'Chevrolet', model: 'Onix', since: '2026-12-22', earliestSince: null,
        firstRentalStart: '2026-11-10', leftOutPayments: 3, leftOutCents: 195000, rentDays: [], lastChange: null,
      };
      edit.carsSince.mockReturnValue(of([car]));
      edit.saveCarSince.mockReturnValue(of({ ...car, since: null }));
      const { fixture, el } = setup(PENDING);
      const notice = text(el.querySelector('[data-left-out]'));
      expect(notice).toContain('R$ 1.950,00 recebidos antes de 22/12 ficaram fora deste repasse');
      expect(notice).toContain('O TEC-0C06 só conta para José desde 22/12.');
      edit.details.mockReturnValue(of(DETAILS));
      tap(fixture, '[data-left-out-include]');
      tap(fixture, '[data-sheet-save]');
      expect(edit.saveCarSince).toHaveBeenCalledWith('o1', 'v1', null);
      expect(el.querySelector('[data-left-out]')).toBeNull();
    });

    it('repassado: "Editar repasse" no lugar de "Mudar datas", e o extrato mostra o que foi salvo', () => {
      const edited = { ...PAID, paidOn: '2026-12-15' };
      edit.editPaid.mockReturnValue(of(edited));
      const { fixture, el } = setup(PAID);
      svc.statement.mockReturnValue(of(edited));
      tap(fixture, 'button[aria-haspopup="menu"]');
      expect(el.querySelector('[data-menu-dates]')).toBeNull();
      expect(el.querySelector('[data-menu-receipt]')).not.toBeNull();
      expect(el.querySelector('[data-menu-undo]')).not.toBeNull();
      tap(fixture, '[data-menu-edit-paid]');
      pickDay('2026-12-15', () => fixture.detectChanges());
      tap(fixture, '[data-sheet-save]');
      expect(edit.editPaid).toHaveBeenCalledWith('o1', WEEK.key, { paidOn: '2026-12-15' });
      expect(hero(el)).toContain('15/12/2026');
      expect(svc.unmark).not.toHaveBeenCalled();
    });

    it('detalhes fora do ar: o extrato continua inteiro e a tela diz o que faltou', () => {
      edit.details.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const { fixture, el } = setup(PENDING);
      expect(total(el)).toBe('R$ 627,80');
      expect(text(el.querySelector('[data-details-error]'))).toContain('Não deu para ler');
      edit.details.mockReturnValue(of(CHOSEN));
      tap(fixture, '[data-details-error] button');
      expect(el.querySelector('[data-details-error]')).toBeNull();
      expect(el.querySelector('[data-payout-trail]')).not.toBeNull();
    });
  });

  describe('Enviar por e-mail', () => {
    const SENT: StatementEmailSend = { period: WEEK.key, status: 'SENT', sentAt: '2026-12-16T12:00:00', attempts: 1 };

    function openMenu(fixture: { detectChanges: () => void }, el: HTMLElement) {
      (el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      return el.querySelector('[data-menu-email]') as HTMLButtonElement | null;
    }

    it('período encerrado: envia, avisa com toast e a ação vira "Reenviar"', () => {
      emailSend.mockReturnValue(of(SENT));
      const { fixture, el } = setup(PENDING);
      const item = openMenu(fixture, el);
      expect(text(item)).toBe('Enviar por e-mail');
      item!.click();
      fixture.detectChanges();
      expect(emailSend).toHaveBeenCalledWith('o1', WEEK.key);
      expect(toast.success).toHaveBeenCalledWith('Prestação de contas enviada por e-mail ao proprietário.');
      const again = openMenu(fixture, el);
      expect(text(again)).toContain('Reenviar por e-mail');
      expect(text(again!.querySelector('[data-menu-email-last]'))).toBe('Último envio 16/12, 12:00');
    });

    it('o back diz que o período já saiu (envio automático): "Reenviar" e o último envio', () => {
      emailStatus.mockReturnValue(of({ period: WEEK.key, status: 'SENT', sentAt: '2026-12-15T08:00:00', attempts: 1 }));
      const { fixture, el } = setup(PENDING);
      expect(emailStatus).toHaveBeenCalledWith('o1', WEEK.key);
      const item = openMenu(fixture, el);
      expect(text(item)).toContain('Reenviar por e-mail');
      expect(text(item!.querySelector('[data-menu-email-last]'))).toBe('Último envio 15/12, 08:00');
    });

    it('consulta da situação falha (rota ainda fora do ar): continua "Enviar", sem toast', () => {
      emailStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const { fixture, el } = setup(PENDING);
      expect(text(openMenu(fixture, el))).toBe('Enviar por e-mail');
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('429: "aguarde alguns minutos", sem toast de erro genérico', () => {
      emailSend.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
      const { fixture, el } = setup(PAID);
      openMenu(fixture, el)!.click();
      fixture.detectChanges();
      expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Aguarde alguns minutos'));
      expect(toast.error).not.toHaveBeenCalled();
      expect(text(openMenu(fixture, el))).toBe('Enviar por e-mail');
    });

    it('o provedor recusou (FAILED): toast de erro, continua "Enviar"', () => {
      emailSend.mockReturnValue(of({ ...SENT, status: 'FAILED', sentAt: null }));
      const { fixture, el } = setup(PENDING);
      openMenu(fixture, el)!.click();
      fixture.detectChanges();
      expect(toast.error).toHaveBeenCalled();
      expect(text(openMenu(fixture, el))).toBe('Enviar por e-mail');
    });

    describe('envio sem confirmação: pode ter chegado', () => {
      const UNSURE: StatementEmailSend = { ...SENT, status: 'UNKNOWN', sentAt: null };
      const MAYBE = 'O e-mail pode ter chegado. Confirme com o proprietário antes de reenviar.';

      const question = (fixture: ComponentFixture<unknown>): ConfirmDialog =>
        fixture.debugElement
          .queryAll(By.directive(ConfirmDialog))
          .map((d) => d.componentInstance as ConfirmDialog)
          .find((d) => d.title() === 'Reenviar a prestação de contas?')!;

      it('avisa que pode ter chegado, sem dizer que não saiu, e reenviar pede confirmação', () => {
        emailSend.mockReturnValue(of(UNSURE));
        const { fixture, el } = setup(PENDING);
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(toast.warning).toHaveBeenCalledWith(MAYBE);
        expect(toast.error).not.toHaveBeenCalled();

        const again = openMenu(fixture, el)!;
        expect(text(again)).toContain('Reenviar por e-mail');
        expect(text(again.querySelector('[data-menu-email-unsure]'))).toBe('O último pode ter chegado');
        again.click();
        fixture.detectChanges();
        expect(emailSend).toHaveBeenCalledTimes(1);
        expect(question(fixture).open()).toBe(true);
        expect(question(fixture).message()).toContain('Confirme com o proprietário');

        emailSend.mockReturnValue(of(SENT));
        question(fixture).confirmed.emit();
        fixture.detectChanges();
        expect(emailSend).toHaveBeenCalledTimes(2);
        expect(question(fixture).open()).toBe(false);
        const sent = openMenu(fixture, el)!;
        expect(sent.querySelector('[data-menu-email-unsure]')).toBeNull();
        expect(text(sent)).toContain('Último envio');
      });

      it('o back já diz que ficou sem confirmação: pergunta, e cancelar não envia', () => {
        emailStatus.mockReturnValue(of(UNSURE));
        const { fixture, el } = setup(PENDING);
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(question(fixture).open()).toBe(true);
        question(fixture).cancelled.emit();
        fixture.detectChanges();
        expect(question(fixture).open()).toBe(false);
        expect(emailSend).not.toHaveBeenCalled();
      });

      it('reenvio que não saiu não apaga a dúvida: a próxima vez ainda pergunta', () => {
        emailStatus.mockReturnValue(of(UNSURE));
        emailSend.mockReturnValue(of({ ...UNSURE, status: 'FAILED' }));
        const { fixture, el } = setup(PENDING);
        openMenu(fixture, el)!.click();
        question(fixture).confirmed.emit();
        fixture.detectChanges();
        expect(toast.error).toHaveBeenCalledTimes(1);
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(emailSend).toHaveBeenCalledTimes(1);
        expect(question(fixture).open()).toBe(true);
      });

      it.each([0, 504])('a resposta se perdeu (%i): vale como sem confirmação', (status) => {
        emailSend.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
        const { fixture, el } = setup(PENDING);
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(toast.warning).toHaveBeenCalledWith(MAYBE);
        expect(toast.error).not.toHaveBeenCalled();
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(emailSend).toHaveBeenCalledTimes(1);
        expect(question(fixture).open()).toBe(true);
      });

      it('recusa do back (409) segue como falha: nada foi enviado, sem pergunta', () => {
        emailSend.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
        const { fixture, el } = setup(PENDING);
        openMenu(fixture, el)!.click();
        fixture.detectChanges();
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(text(openMenu(fixture, el))).toBe('Enviar por e-mail');
      });
    });

    it('período em aberto: sem a ação (o back só envia período encerrado)', () => {
      const { fixture, el } = setup({ ...PENDING, period: NOW }, { periodo: NOW.key });
      expect(openMenu(fixture, el)).toBeNull();
    });

    it('sem e-mail no cadastro: a ação aparece travada, com o motivo, e não chama o back', () => {
      emailOwner = of({ companyEnabled: true, hasEmail: false, optedOut: false });
      const { fixture, el } = setup(PENDING);
      const item = openMenu(fixture, el)!;
      expect(item.getAttribute('aria-disabled')).toBe('true');
      expect(text(item.querySelector('[data-menu-email-blocked]'))).toContain('Sem e-mail no cadastro');
      item.click();
      expect(emailSend).not.toHaveBeenCalled();
    });

    it('back sem a rota (leitura falha): a ação não aparece', () => {
      emailOwner = throwError(() => new HttpErrorResponse({ status: 404 }));
      const { fixture, el } = setup(PENDING);
      expect(openMenu(fixture, el)).toBeNull();
    });
  });
});
