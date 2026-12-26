import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyHistoryService } from '../../../services/company-history.service';
import { STAFF_SETS, everyTestAsOwner, signInStaff } from '../../../services/staff-access.testing';
import { renderNext } from '../../../services/ui-next.testing';
import type { PersonHistoryResponse } from '../../../types/company-history.types';
import { ANA, ENTRIES } from './history.testing';
import { PersonHistory } from './person-history';

everyTestAsOwner();

const ANSWER: PersonHistoryResponse = {
  personId: ANA,
  name: 'Ana',
  actionsThisMonth: 34,
  lastActionAt: ENTRIES[0].occurredAt,
  latest: ENTRIES.slice(0, 2),
};
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function render(answer: unknown = of(ANSWER)) {
  const person = vi.fn((_id: string): unknown => answer);
  const fixture = renderNext(PersonHistory, { personId: ANA }, [
    provideRouter([]),
    { provide: CompanyHistoryService, useValue: { person } },
  ]);
  return { fixture, el: fixture.nativeElement as HTMLElement, person };
}
const href = (el: HTMLElement) => el.querySelector('[data-person-activity]')?.getAttribute('href');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('the history in the sheet of a person', () => {
  it('this month, the last act and the latest ones, with the way to all of them', () => {
    const { el, person } = render();
    expect(person).toHaveBeenCalledWith(ANA);
    expect(flat(el.querySelector('[data-person-numbers]'))).toMatch(
      /ações no mês 34.*última ação, hoje ?10h14/,
    );
    const latest = [...el.querySelectorAll('[data-person-latest] li')].map(flat);
    expect(latest[0]).toMatch(/Deu baixa.*600,00.*Hoje, às 10h14/);
    expect(latest[1]).toContain('De R$ 650,00 para R$ 600,00');
    expect(href(el)).toBe(`/configuracoes/membros/atividade?pessoa=${ANA}`);
  });

  it('a last act of another month opens that month', () => {
    const { el } = render(
      of({ ...ANSWER, actionsThisMonth: 0, lastActionAt: '2026-10-03T12:00:00Z' }),
    );
    expect(href(el)).toContain('de=2026-10-01&ate=2026-10-31');
    expect(flat(el)).toContain('última ação, 03/10/2026');
  });

  it('someone who never did anything', () => {
    const { el } = render(of({ ...ANSWER, actionsThisMonth: 0, lastActionAt: null, latest: [] }));
    expect(flat(el)).toMatch(/última ação ?Nenhuma/);
    expect(el.querySelector('[data-person-latest], [data-person-activity]')).toBeNull();
  });

  it('a failure stays in the block and tries again; a refusal shows nothing', () => {
    const failed = render(throwError(() => new HttpErrorResponse({ status: 500 })));
    failed.person.mockReturnValue(of(ANSWER));
    failed.el.querySelector<HTMLButtonElement>('[data-person-retry]')!.click();
    failed.fixture.detectChanges();
    expect(flat(failed.el)).toContain('34');
    TestBed.resetTestingModule();
    const refused = render(throwError(() => new HttpErrorResponse({ status: 403 })));
    expect(flat(refused.el)).toBe('');
  });

  it('the team does not read it', () => {
    signInStaff(STAFF_SETS.Financeiro);
    const { el, person } = render();
    expect(person).not.toHaveBeenCalled();
    expect(flat(el)).toBe('');
  });
});
