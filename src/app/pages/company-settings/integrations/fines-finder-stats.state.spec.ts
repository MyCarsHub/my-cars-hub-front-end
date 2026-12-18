import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { FineLookupService } from '../../../services/fine-lookup.service';
import type {
  FineLookupHistoryItem,
  FineLookupHistoryPage,
} from '../../../types/fine-lookup-stats.types';
import { FinesFinderRuns } from './fines-finder-runs';
import { FinesFinderStatsState } from './fines-finder-stats.state';
import { HISTORY_PAGE_SIZE } from './fines-finder-stats.view';

function item(i: number): FineLookupHistoryItem {
  return {
    kind: 'ONE_OFF',
    day: '2026-12-15',
    finishedAt: '2026-12-15T10:00:00Z',
    runId: `run-${i}`,
    vehicleId: 'v-1',
    plate: 'ABC1D23',
    brand: 'Fiat',
    model: 'Mobi',
    lookups: 1,
    failed: 0,
    outcome: 'NOT_FOUND',
    finesFound: 0,
    billedCents: 536,
  };
}

function page(n: number, total: number, count = HISTORY_PAGE_SIZE): FineLookupHistoryPage {
  const from = n * HISTORY_PAGE_SIZE;
  return {
    content: Array.from({ length: count }, (_, k) => item(from + k)),
    page: n,
    size: HISTORY_PAGE_SIZE,
    total,
  };
}

@Component({
  imports: [FinesFinderRuns],
  providers: [FinesFinderStatsState],
  template: `<app-fines-finder-runs
    [state]="st.runs()"
    [hasMore]="st.hasMore()"
    [loadingMore]="st.loadingMore()"
    [moreFailed]="st.moreFailed()"
    (more)="st.loadMore()"
  />`,
})
class Host {
  readonly st = inject(FinesFinderStatsState);
}

/** "Últimas buscas" com "Ver mais" (prod: 10 avulsas escondiam a passada automática do dia). */
describe('FinesFinderStatsState — Ver mais', () => {
  let calls: number[];
  let reply: (p: number) => Observable<FineLookupHistoryPage>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    calls = [];
    reply = (p) => of(page(p, 13, p === 0 ? 10 : 3));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        {
          provide: FineLookupService,
          useValue: {
            stats: () => of(null),
            history: (p: number) => {
              calls.push(p);
              return reply(p);
            },
          },
        },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.st.loadHistory();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () => el.querySelectorAll('[data-testid="finder-run"]').length;
    const more = () => el.querySelector<HTMLButtonElement>('[data-testid="finder-runs-more"]');
    return { fixture, st: fixture.componentInstance.st, rows, more };
  }

  it('mostra 10, "Ver mais" pede a página 1, soma as linhas e o botão some com tudo lido', () => {
    const { fixture, rows, more } = render();
    expect(rows()).toBe(10);
    expect(more()?.textContent?.trim()).toBe('Ver mais');
    expect(more()?.className).toContain('min-h-11');

    more()?.click();
    fixture.detectChanges();
    expect(calls).toEqual([0, 1]);
    expect(rows()).toBe(13);
    expect(more()).toBeNull();
  });

  it('tudo numa página: sem "Ver mais"', () => {
    reply = (p) => of(page(p, 4, 4));
    const { rows, more } = render();
    expect(rows()).toBe(4);
    expect(more()).toBeNull();
  });

  it('falha no "Ver mais": as linhas ficam e o botão segue para tentar de novo', () => {
    const { fixture, rows, more, st } = render();
    reply = () => throwError(() => new Error('500'));
    more()?.click();
    fixture.detectChanges();
    expect(rows()).toBe(10);
    expect(st.moreFailed()).toBe(true);
    expect(more()).not.toBeNull();
  });

  it('recarregar cancela o "Ver mais" em curso: a página velha não entra', () => {
    const pending = new Subject<FineLookupHistoryPage>();
    const { fixture, rows, more, st } = render();
    reply = (p) => (p === 1 ? pending : of(page(0, 13)));
    more()?.click();
    st.loadHistory();
    pending.next(page(1, 13, 3));
    fixture.detectChanges();
    expect(rows()).toBe(10);
    expect(st.loadingMore()).toBe(false);
  });

  it('busca nova entre as páginas: a linha empurrada para a página seguinte não aparece duas vezes', () => {
    const { fixture, rows, more } = render();
    // Uma busca nova entrou no topo: a página 1 começa pela última linha já mostrada (run-9).
    reply = () => of({ ...page(1, 14, 0), content: [item(9), item(10), item(11), item(12), item(13)] });
    more()?.click();
    fixture.detectChanges();
    expect(rows()).toBe(14);
    expect(more()).toBeNull();
  });

  it('página vazia antes do total: o botão some', () => {
    const { fixture, more } = render();
    reply = (p) => of(page(p, 13, 0));
    more()?.click();
    fixture.detectChanges();
    expect(more()).toBeNull();
  });
});
