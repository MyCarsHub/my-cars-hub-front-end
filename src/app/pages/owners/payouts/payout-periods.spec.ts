import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnersService } from '../../../services/owners.service';
import { Owner, PayoutFrequency } from '../../../types/owner.types';
import { PayoutPeriodRef, PeriodSummary } from '../../../types/owner-period.types';
import { periodContaining, periodFromKey } from '../../../utils/payout-periods';
import { PayoutPeriods } from './payout-periods';

function owner(id: string, name: string, freq: PayoutFrequency | null): Owner {
  return {
    id,
    createdDate: null,
    fullName: name,
    cpfMasked: null,
    cnpjMasked: null,
    phone: null,
    email: null,
    pixKeyMasked: 'p***@x.com',
    feeType: 'PERCENT',
    feeValue: 1000,
    payoutFrequency: freq,
    administratorName: null,
    consentAt: null,
    vehicleCount: 1,
    complete: true,
  };
}

function summaryFor(frequency: PayoutFrequency, period: string | null): PeriodSummary {
  const p: PayoutPeriodRef = period ? periodFromKey(frequency, period) : periodContaining(frequency, '2026-12-14');
  return {
    period: p,
    pendingCents: 62780,
    pendingCount: 1,
    paidCents: 50000,
    paidCount: 1,
    ownerCount: 2,
    owners: [
      { ownerId: 'o1', ownerName: 'José Antônio', period: p, carCount: 1, totalCents: 62780, status: 'PENDING', paidOn: null, markedAt: null, carriedFromEarlierCents: 12400 },
      { ownerId: 'o2', ownerName: 'Maria Lima', period: p, carCount: 2, totalCents: 50000, status: 'PAID', paidOn: '2026-12-15', markedAt: '2026-12-15T09:00:00', carriedFromEarlierCents: 0 },
    ],
  };
}

describe('PayoutPeriods', () => {
  let periods: { summary: ReturnType<typeof vi.fn>; mark: ReturnType<typeof vi.fn>; uploadReceipt: ReturnType<typeof vi.fn> };

  function setup(
    owners: Owner[],
    query: Record<string, string> = {},
    answer: (f: PayoutFrequency, p: string | null) => Observable<PeriodSummary> = (f, p) => of(summaryFor(f, p)),
  ) {
    TestBed.resetTestingModule();
    periods = {
      summary: vi.fn(answer),
      mark: vi.fn().mockReturnValue(of({})),
      uploadReceipt: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [PayoutPeriods],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: OwnersService, useValue: { list: () => of(owners) } },
        { provide: OwnerPayoutPeriodsService, useValue: periods },
        { provide: OwnerPayoutEditService, useValue: { days: () => NEVER, previewDates: () => NEVER } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PayoutPeriods);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (el: HTMLElement, sel: string) => (el.querySelector(sel) as HTMLButtonElement).click();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Quarta, 16/12/2026, meio-dia em São Paulo.
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('abas só das frequências em uso; abre na com mais proprietários, no período corrente', () => {
    const { el } = setup([owner('o1', 'A', 'WEEKLY'), owner('o2', 'B', 'WEEKLY'), owner('o3', 'C', 'MONTHLY')]);
    expect(el.querySelector('[data-testid="freq-WEEKLY"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="freq-MONTHLY"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="freq-BIWEEKLY"]')).toBeNull();
    expect(periods.summary).toHaveBeenCalledWith('WEEKLY', '2026-12-14');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Semana de 14/12 a 20/12');
    expect((el.querySelector('[data-period-next]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('semanal: setas andam uma semana', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-07');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Semana de 07/12 a 13/12');
    click(el, '[data-period-next]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-14');
  });

  it('quinzenal: setas andam 14 dias', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'BIWEEKLY')]);
    expect(periods.summary).toHaveBeenLastCalledWith('BIWEEKLY', '2026-12-14');
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('BIWEEKLY', '2026-11-30');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Quinzena de 30/11 a 13/12');
  });

  it('mensal (e sem frequência): setas andam um mês e trocar de aba volta ao corrente', () => {
    const { fixture, el } = setup([owner('o1', 'A', null), owner('o2', 'B', 'WEEKLY')], {
      freq: 'MONTHLY',
      periodo: '2026-10',
    });
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-10');
    expect(text(el.querySelector('[data-period-title]'))).toBe('Outubro de 2026');
    click(el, '[data-period-next]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-11');
    click(el, '[data-testid="freq-WEEKLY"]');
    fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('WEEKLY', '2026-12-14');
  });

  it('chave da URL que o back recusa: "Período não encontrado", e o botão volta ao corrente', () => {
    const r = setup([owner('o1', 'A', 'MONTHLY')], { freq: 'MONTHLY', periodo: '2027-02' }, (f, p) =>
      p === '2027-02' ? throwError(() => new HttpErrorResponse({ status: 400 })) : of(summaryFor(f, p)),
    );
    expect(periods.summary).toHaveBeenCalledWith('MONTHLY', '2027-02');
    expect(text(r.el.querySelector('[data-period-not-found]'))).toContain('Período não encontrado');
    expect(r.el.querySelector('[data-periods-hero]')).toBeNull();
    click(r.el.querySelector('[data-period-not-found]') as HTMLElement, 'button');
    r.fixture.detectChanges();
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-12');
    expect(r.el.querySelector('[data-period-not-found]')).toBeNull();
    expect(r.el.querySelector('[data-periods-hero]')).not.toBeNull();
  });

  it('chave da URL que não é a do período devolvido pelo back: não deduz nada, "Período não encontrado"', () => {
    const r = setup([owner('o1', 'A', 'WEEKLY')], { freq: 'WEEKLY', periodo: '2026-12-08' }, (f) =>
      of(summaryFor(f, '2026-12-07')),
    );
    expect(periods.summary).toHaveBeenCalledWith('WEEKLY', '2026-12-08');
    expect(r.el.querySelector('[data-period-not-found]')).not.toBeNull();
    expect(r.el.querySelector('[data-period-row]')).toBeNull();
  });

  it('período em andamento: sem atalho de marcar, com o aviso', () => {
    const { el } = setup([owner('o1', 'A', 'WEEKLY')]);
    expect(el.querySelector('[data-period-mark]')).toBeNull();
    expect(el.querySelector('[data-periods-open]')).not.toBeNull();
  });

  it('total a repassar pintado e lista com chip e atalho de marcar (período encerrado)', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    expect(el.querySelector('[data-periods-open]')).toBeNull();
    expect(text(el.querySelector('[data-periods-pending]'))).toBe('R$ 627,80');
    const rows = el.querySelectorAll('[data-period-row]');
    expect(rows.length).toBe(2);
    expect(text(rows[0].querySelector('[data-period-chip]'))).toBe('Pendente');
    expect(text(rows[1].querySelector('[data-period-chip]'))).toBe('Pago em 15/12');
    expect(rows[1].querySelector('[data-period-mark]')).toBeNull();
    // Só informa o que veio de antes: o total da linha não muda.
    expect(text(rows[0].querySelector('[data-period-carried]'))).toBe('inclui R$ 124,00 de períodos anteriores');
    expect(text(rows[0].querySelector('[data-period-total]'))).toBe('R$ 627,80');
    expect(rows[1].querySelector('[data-period-carried]')).toBeNull();
    expect(rows[0].querySelector('[data-period-open]')?.getAttribute('href')).toContain('/proprietarios/o1/repasse?periodo=');
    click(rows[0] as HTMLElement, '[data-period-mark]');
    fixture.detectChanges();
    expect(text(document.querySelector('[data-mark-total]'))).toBe('R$ 627,80');
    (document.querySelector('[data-mark-confirm]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(periods.mark).toHaveBeenCalledWith('o1', '2026-12-07', { paidOn: '2026-12-16', amountCents: 62780, end: '2026-12-13' });
  });

  it('marcar com as datas mudadas no meio (409): a folha fica com o motivo e o repasse de agora', () => {
    const now = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-15' };
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    click(el, '[data-period-mark]');
    fixture.detectChanges();
    const s = summaryFor('WEEKLY', '2026-12-07');
    periods.summary.mockReturnValue(of({ ...s, owners: [{ ...s.owners[0], period: now, totalCents: 90000 }] }));
    const message = 'As datas deste repasse mudaram.';
    periods.mark.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: { message } })));
    click(el, '[data-mark-confirm]');
    fixture.detectChanges();
    expect(text(el.querySelector('app-mark-payout-sheet app-alert-banner'))).toContain(message);
    expect(text(el.querySelector('[data-mark-total]'))).toBe('R$ 900,00');
    click(el, '[data-mark-confirm]');
    expect(periods.mark).toHaveBeenLastCalledWith('o1', '2026-12-07', { paidOn: '2026-12-16', amountCents: 90000, end: '2026-12-15' });
  });

  it('datas escolhidas: a linha mostra o intervalo, e dois repasses do mesmo proprietário aparecem', () => {
    const long = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-15' };
    const rest = { key: '2026-12-16', frequency: 'WEEKLY' as const, start: '2026-12-16', end: '2026-12-20' };
    const { el } = setup([owner('o1', 'A', 'WEEKLY')], {}, (f, p) => {
      const s = summaryFor(f, p);
      return of({ ...s, owners: [long, rest].map((period) => ({ ...s.owners[0], period })) });
    });
    const rows = el.querySelectorAll('[data-period-row]');
    expect(rows.length).toBe(2);
    expect(text(rows[0])).toContain('1 carro · 07/12 a 15/12');
    expect(text(rows[1])).toContain('1 carro · 16/12 a 20/12');
    expect(text(el)).not.toMatch(/datas escolhidas|período parcial/);
  });

  it('"Mudar" na folha de marcar troca para "Mudar datas" do mesmo repasse', () => {
    const { fixture, el } = setup([owner('o1', 'A', 'WEEKLY')]);
    click(el, '[data-period-prev]');
    fixture.detectChanges();
    click(el, '[data-period-mark]');
    fixture.detectChanges();
    click(el, '[data-mark-change-dates]');
    fixture.detectChanges();
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();
  });

  it('sem proprietários: estado vazio com o caminho do cadastro', () => {
    const { el } = setup([]);
    expect(text(el.querySelector('[data-periods-empty]'))).toContain('Nenhum proprietário ainda');
    expect(periods.summary).not.toHaveBeenCalled();
  });
});
