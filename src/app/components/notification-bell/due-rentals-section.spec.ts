import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChargesDueService } from '../../services/charges-due.service';
import { chargeDue, chargesDue, dueGroup } from '../../services/charges-due.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { ChargesDue } from '../../types/charges-due.types';
import { DueRentalsSection } from './due-rentals-section';
import { NotificationBellStore } from './notification-bell.store';

const DAY = chargesDue({
  overdue: dueGroup(chargeDue({ status: 'PAST_DUE', owedCents: 135000 })),
  dueToday: dueGroup(chargeDue(), chargeDue({ chargeId: 'c2', rentalId: 'r2' })),
  upcoming: dueGroup(chargeDue({ rentalId: 'r3' })),
});

describe('DueRentalsSection: Aluguel in Vencimentos', () => {
  let read: ReturnType<typeof vi.fn<() => Observable<ChargesDue>>>;

  beforeEach(() => {
    read = vi.fn(() => of(DAY));
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([{ path: '**', children: [] }]),
        { provide: ChargesDueService, useValue: { read } },
      ],
    });
  });

  function show() {
    const fixture = TestBed.createComponent(DueRentalsSection);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const lines = () =>
      [...el.querySelectorAll('a')].map((a) => [
        ...[...a.querySelectorAll('[data-due-words]')].map((e) => e.textContent!.trim()),
        a.getAttribute('href'),
      ]);
    return { fixture, el, lines };
  }

  it('three lines, each opening its own tab of the rentals', () => {
    const { el, lines } = show();
    expect(el.querySelector('h3')!.textContent).toBe('Aluguel');
    expect(lines()).toEqual([
      ['Com atraso', '1 aluguel', 'R$ 1.350,00', '/alugueis?emAtraso=true'],
      ['Vencem hoje', '2 aluguéis', 'R$ 1.300,00', '/alugueis?vencem=hoje'],
      ['Próximos 7 dias', '1 aluguel', 'R$ 650,00', '/alugueis?vencem=7dias'],
    ].map((l) => l.map((t) => t.replace('R$ ', 'R$\u00a0'))));
  });

  it('what was not generated and is not due yet is not late: named apart, and the amount stays the one of the panel', () => {
    const failed = (chargeId: string, dueDate: string) =>
      chargeDue({ chargeId, rentalId: chargeId, status: 'FAILED', dueDate, owedCents: 50000 });
    const late = chargeDue({ status: 'PAST_DUE', dueDate: '2026-12-28', owedCents: 70000 });
    read.mockReturnValue(of(chargesDue({ overdue: dueGroup(late, failed('f1', '2027-01-02')) })));
    expect(show().lines()[0].slice(1, 3)).toEqual(['1 aluguel, 1 cobrança não foi gerada', 'R$\u00a01.200,00']);
    // Past its day it is owed and late, generated or not.
    read.mockReturnValue(of(chargesDue({ overdue: dueGroup(late, failed('f1', '2026-12-30')) })));
    expect(show().lines()[0].slice(1, 3)).toEqual(['2 aluguéis', 'R$\u00a01.200,00']);
    // Today is not late yet.
    read.mockReturnValue(
      of(chargesDue({ overdue: dueGroup(failed('f1', '2026-12-31'), failed('f2', '2027-01-02')) })),
    );
    expect(show().lines()[0].slice(1, 3)).toEqual(['2 cobranças não foram geradas', 'R$\u00a01.000,00']);
  });

  it('a line closes the bell', () => {
    const store = TestBed.inject(NotificationBellStore);
    store.openOn('vencimentos');
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    show().el.querySelector('a')!.click();
    expect(store.open()).toBe(false);
  });

  it('nothing late and nothing ahead: one sentence, no line', () => {
    read.mockReturnValue(of(chargesDue()));
    const { el, lines } = show();
    expect(lines()).toEqual([]);
    expect(el.textContent).toContain('Nenhum aluguel com atraso nem vencendo nos próximos 7 dias.');
  });

  it('holds the place of the three lines while it loads', () => {
    const answer = new Subject<ChargesDue>();
    read.mockReturnValue(answer);
    const { fixture, el, lines } = show();
    expect(el.querySelectorAll('[data-due-rentals-loading] > *')).toHaveLength(3);
    answer.next(DAY);
    answer.complete();
    fixture.detectChanges();
    expect(el.querySelector('[data-due-rentals-loading]')).toBeNull();
    expect(lines()).toHaveLength(3);
  });

  it('no answer (the server does not have the route yet): says so and asks again', () => {
    read.mockReturnValueOnce(throwError(() => new Error('404')));
    const { fixture, el, lines } = show();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(
      'Não foi possível carregar os aluguéis.',
    );
    expect(lines()).toEqual([]);
    document.body.append(el);
    el.querySelector('button')!.focus();
    el.querySelector('button')!.click();
    fixture.detectChanges();
    // The button left: the focus waits on the title of the part, inside the bell.
    expect(document.activeElement).toBe(el.querySelector('h3'));
    el.remove();
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(lines()).toHaveLength(3);
  });
});
