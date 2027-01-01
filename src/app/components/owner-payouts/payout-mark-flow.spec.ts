import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { everyTestAsOwner } from '../../services/staff-access.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { PeriodStatement } from '../../types/owner-period.types';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { PayoutMarkFlow } from './payout-mark-flow';
import { amountField, locked } from './payout-sheets.testing';

everyTestAsOwner();

const WEEK = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-13' };
/** As datas mudaram: o repasse daquele dia agora é este. */
const NOW = { ...WEEK, key: '2026-12-05', start: '2026-12-05', end: '2026-12-15' };
const statement = (extra: Partial<PeriodStatement> = {}) =>
  ({
    ownerId: 'o1', ownerName: 'José Exemplo', period: WEEK, status: 'PENDING', totalCents: 75180,
    pixKeyMasked: null, paidOn: null, ...extra,
  }) as PeriodStatement;

describe('PayoutMarkFlow: marcar a partir de uma lista', () => {
  let periods: Record<'mark' | 'uploadReceipt' | 'statement' | 'periods', ReturnType<typeof vi.fn>>;
  let toast: Record<'success' | 'error' | 'warning', ReturnType<typeof vi.fn>>;

  /** A linha não traz o total: a folha espera o extrato lido no toque. */
  function open(first: Observable<PeriodStatement> = of(statement())) {
    periods = {
      mark: vi.fn(() => NEVER),
      uploadReceipt: vi.fn(),
      statement: vi.fn(() => first),
      periods: vi.fn(() => of([{ period: NOW }])),
    };
    toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideNoopAnimations(),
        { provide: OwnerPayoutPeriodsService, useValue: periods },
        { provide: OwnerPayoutEditService, useValue: { days: () => NEVER, previewDates: () => NEVER } },
        { provide: NotificationService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(PayoutMarkFlow);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.detectChanges();
    fixture.componentInstance.open({
      ownerId: 'o1', ownerName: 'José Exemplo', period: WEEK, totalCents: null, pixKeyMasked: null,
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (sel: string) => (el.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const click = (sel: string) => {
      (el.querySelector(sel) as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, text, click, changed };
  }

  /** Abre a folha e leva um 409; `reply` responde a leitura seguinte. */
  function conflict(reply: Observable<PeriodStatement>, typed?: string) {
    const r = open();
    if (typed) {
      amountField().value = typed;
      amountField().dispatchEvent(new Event('input'));
      r.fixture.detectChanges();
    }
    periods.statement.mockReturnValue(reply);
    periods.mark.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'As datas deste repasse mudaram.' } })),
    );
    r.click('[data-mark-confirm]');
    return r;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('a folha mostra e manda o total do extrato lido no toque', () => {
    const { text, click } = open();
    expect(periods.statement).toHaveBeenCalledWith('o1', WEEK.key);
    expect(text('[data-mark-total]')).toBe('R$ 751,80');
    expect(amountField().value).toBe('751,80');
    click('[data-mark-confirm]');
    expect(periods.mark).toHaveBeenCalledWith('o1', WEEK.key, {
      paidOn: '2026-12-16', amountCents: 75180, end: WEEK.end, expectedTotalCents: 75180,
    });
  });

  it('o extrato não abre: diz o motivo e a folha não aparece', () => {
    const { fixture, el } = open(throwError(() => new HttpErrorResponse({ status: 404, error: { message: 'Sumiu.' } })));
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Sumiu.');
    expect(fixture.componentInstance.opening()).toBeNull();
  });

  it('409: espera o extrato do proprietário, mesmo em outro período, e confirma o de agora', () => {
    const reply = new Subject<PeriodStatement>();
    const { fixture, el, text, click, changed } = conflict(reply);
    const confirm = el.querySelector('[data-mark-confirm]') as HTMLButtonElement;
    expect(text('app-mark-payout-sheet app-alert-banner')).toContain('As datas deste repasse mudaram.');
    expect(locked(confirm)).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(periods.statement).toHaveBeenLastCalledWith('o1', NOW.key);
    el.querySelector('#mark-payout-form')!.dispatchEvent(new Event('submit'));
    expect(periods.mark).toHaveBeenCalledTimes(1);
    reply.next(statement({ period: NOW, totalCents: 90000 }));
    fixture.detectChanges();
    expect(text('[data-mark-total]')).toBe('R$ 900,00');
    expect(locked(confirm)).toBe(false);
    click('[data-mark-confirm]');
    expect(periods.mark).toHaveBeenLastCalledWith('o1', NOW.key, {
      paidOn: '2026-12-16', amountCents: 90000, end: NOW.end, expectedTotalCents: 90000,
    });
  });

  it('409 com valor digitado: o valor fica, com o total novo ao lado', () => {
    const { text, click } = conflict(of(statement({ period: NOW, totalCents: 90000 })), '700,00');
    expect(amountField().value).toBe('700,00');
    expect(text('[data-mark-total]')).toBe('R$ 900,00');
    expect(text('[data-mark-hint]')).toContain('O total agora é R$ 900,00.');
    click('[data-mark-confirm]');
    expect(periods.mark).toHaveBeenLastCalledWith('o1', NOW.key, {
      paidOn: '2026-12-16', amountCents: 70000, end: NOW.end, expectedTotalCents: 90000,
    });
  });

  it('409 e o repasse já está marcado: fecha e diz que alguém já marcou, sem o aviso de sucesso', () => {
    const { el } = conflict(of(statement({ status: 'PAID', paidOn: '2026-12-15' })));
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(toast.warning).toHaveBeenCalledWith(
      'Alguém já marcou este repasse como feito, com Pix em 15/12. Nada foi marcado agora.',
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('409 e não dá para ler o repasse de agora: fecha com o motivo', () => {
    const reason = 'Proprietário não encontrado.';
    const { el } = conflict(throwError(() => new HttpErrorResponse({ status: 404, error: { message: reason } })));
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(reason);
  });

  it('marcar sem resposta: ao fechar a folha a lista é lida de novo', () => {
    const { fixture, el, click, changed } = open();
    periods.mark.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    click('[data-mark-confirm]');
    expect(changed).not.toHaveBeenCalled();
    (fixture.debugElement.query(By.directive(BottomSheet)).componentInstance as BottomSheet).closed.emit();
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
  });

  it('"Mudar" na folha de marcar troca para "Mudar datas" do mesmo repasse', () => {
    const { el, click } = open();
    click('[data-mark-change-dates]');
    expect(el.querySelector('app-mark-payout-sheet')).toBeNull();
    expect(el.querySelector('app-change-payout-dates-sheet')).not.toBeNull();
  });
});
