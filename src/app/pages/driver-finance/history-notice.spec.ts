import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { map } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DriverEarnings } from './driver-earnings';
import { DriverExpenses } from './driver-expenses';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource, toCalendar, toDashboard } from './driver-finance.source';
import { FakeFinanceSource, TODAY, expense, income } from './driver-finance.testing';
import { saveErrorMessage } from './ledger-entry-state';

/** What `GET /v1/driver/ledger`, `/dashboard` and `/calendar` say about the older entries. */
const HIDDEN = { limited: true, visibleFrom: '2026-07-01', hasOlder: true };
const ALL = { limited: false, visibleFrom: null, hasOlder: false };

class Source extends FakeFinanceSource {
  history: typeof HIDDEN | typeof ALL | undefined = HIDDEN;
  override dashboard(from: string, to: string) {
    return super.dashboard(from, to).pipe(map((data) => ({ ...data, history: this.history })));
  }
  override calendar(month: string) {
    return super.calendar(month).pipe(map((data) => ({ ...data, history: this.history })));
  }
}

describe('older entries without the plan', () => {
  let source: Source;
  let fixture: ComponentFixture<unknown>;
  const q = <T extends HTMLElement>(sel: string) => document.body.querySelector<T>(sel);
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const notice = () => q<HTMLAnchorElement>('[data-history-older]');

  function open(page: Type<unknown>): void {
    TestBed.configureTestingModule({
      imports: [page],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideUiNextOn(),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    fixture = TestBed.createComponent(page);
    fixture.detectChanges();
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    source = new Source();
    source.items = [income(), expense()];
  });

  it.each([
    ['Ganhos', DriverEarnings],
    ['Custos', DriverExpenses],
    ['the start page', DriverDashboard],
  ])('%s says that they exist, that nothing was deleted, and offers the plan', (_, page) => {
    open(page);
    expect(text(notice())).toContain('Você tem lançamentos mais antigos');
    expect(text(notice())).toContain('antes de 01/07/2026');
    expect(text(notice())).toContain('Nada foi apagado');
    expect(notice()!.getAttribute('href')).toBe('/meu-plano');
  });

  it.each([
    ['with the plan or invited by a rental company', ALL],
    ['limited, but with nothing older', { ...HIDDEN, hasOlder: false }],
    ['a server that does not tell', undefined],
  ])('%s: not a word about a limit', (_, history) => {
    source.history = history as typeof HIDDEN;
    open(DriverEarnings);
    expect(notice()).toBeNull();
  });

  it('only older ones: never says that he has not entered any yet', () => {
    source.items = [];
    open(DriverEarnings);
    expect(text(document.body)).not.toContain('Você ainda não lançou nenhum ganho');
    expect(text(document.body)).toContain('Nenhum lançamento neste período');
    expect(notice()).not.toBeNull();
  });

  it('the calendar explains an empty month from before the limit', () => {
    open(DriverDashboard);
    [...document.body.querySelectorAll<HTMLButtonElement>('[data-home-more] button')]
      .find((b) => text(b).includes('Calendário financeiro'))!
      .click();
    fixture.detectChanges();
    const inside = () => text(q('app-bottom-sheet [data-history-older]'));
    expect(inside(), 'October is all visible').toBe('');
    for (let i = 0; i < 4; i++) {
      q<HTMLButtonElement>('button[aria-label="Mês anterior"]')!.click();
      fixture.detectChanges();
    }
    expect(source.calendarCalls.at(-1)).toBe('2026-06');
    expect(inside()).toContain('antes de 01/07/2026');
  });

  it('reads the field of the server, and nothing when it is not there', () => {
    expect(toDashboard({ history: HIDDEN }, '', '').history).toEqual(HIDDEN);
    expect(toCalendar({ history: HIDDEN }, '2026-06').history).toEqual(HIDDEN);
    expect(toDashboard({}, '', '').history).toBeNull();
    expect(toCalendar({}, '2026-06').history).toBeNull();
  });

  it('compares with the period before only when he sees all of it', () => {
    const answer = { previousEfficiency: { avgPerRideCents: 1500 }, history: HIDDEN };
    // The 30 days before 10/09 start on 11/08; the ones before 20/07, on 20/06, hidden.
    expect(toDashboard(answer, '2026-09-10', '2026-10-09').previousEfficiency).not.toBeNull();
    expect(toDashboard(answer, '2026-07-20', '2026-08-18').previousEfficiency).toBeNull();
    const whole = { ...answer, history: { ...HIDDEN, hasOlder: false } };
    expect(toDashboard(whole, '2026-07-20', '2026-08-18').previousEfficiency).not.toBeNull();
  });

  it('an entry refused for being too old says why, not "confira os valores"', () => {
    const refusal = new HttpErrorResponse({
      status: 400,
      error: { code: 'HISTORY_LIMIT', field: 'occurredOn', message: 'x' },
    });
    expect(saveErrorMessage(refusal, 'salvar')).toContain('Sem o plano');
    expect(saveErrorMessage(refusal, 'salvar')).toContain('data mais recente');
  });
});
