import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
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

  function setup(owners: Owner[], query: Record<string, string> = {}) {
    TestBed.resetTestingModule();
    periods = {
      summary: vi.fn((f: PayoutFrequency, p: string | null) => of(summaryFor(f, p))),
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

  it('período futuro na URL cai no corrente', () => {
    setup([owner('o1', 'A', 'MONTHLY')], { freq: 'MONTHLY', periodo: '2027-02' });
    expect(periods.summary).toHaveBeenLastCalledWith('MONTHLY', '2026-12');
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
    expect(periods.mark).toHaveBeenCalledWith('o1', '2026-12-07', { paidOn: '2026-12-16', amountCents: 62780 });
  });

  it('sem proprietários: estado vazio com o caminho do cadastro', () => {
    const { el } = setup([]);
    expect(text(el.querySelector('[data-periods-empty]'))).toContain('Nenhum proprietário ainda');
    expect(periods.summary).not.toHaveBeenCalled();
  });
});
