import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';

import { FineLookupService } from '../../../services/fine-lookup.service';
import type {
  FineLookupHistoryPage,
  FineLookupStats,
  FineLookupStatsPeriod,
} from '../../../types/fine-lookup-stats.types';
import {
  HISTORY_PAGE_SIZE,
  type HistoryRow,
  type MonthRow,
  historyRow,
  monthRows,
  statsKpiDetails,
} from './fines-finder-stats.view';

/** Os quatro estados de cada cartão: lendo, falhou, vazio ou com dados. */
export type CardState<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'content'; readonly value: T };

/** `undefined` = lendo; `null` = falhou. */
type Read<T> = T | null | undefined;

function stateOf<T, V>(read: Read<T>, isEmpty: (t: T) => boolean, view: (t: T) => V): CardState<V> {
  if (read === undefined) return { kind: 'loading' };
  if (read === null) return { kind: 'error' };
  return isEmpty(read) ? { kind: 'empty' } : { kind: 'content', value: view(read) };
}

/**
 * FEAT-0676 — dados do período e das últimas buscas do Buscador de multas, fora da página para
 * ela não crescer. Provido no componente. Trocar o período pede de novo só as estatísticas; as
 * duas leituras passam por `switchMap`, então a resposta velha é descartada.
 */
@Injectable()
export class FinesFinderStatsState {
  private readonly service = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);

  readonly period = signal<FineLookupStatsPeriod>('MONTH');
  readonly stats = signal<Read<FineLookupStats>>(undefined);
  private readonly history = signal<Read<FineLookupHistoryPage>>(undefined);

  private readonly statsRequests = new Subject<FineLookupStatsPeriod>();
  private readonly historyRequests = new Subject<void>();

  readonly details = computed(() => {
    const s = this.stats();
    return s ? statsKpiDetails(s) : null;
  });

  readonly months = computed<CardState<MonthRow[]>>(() =>
    stateOf(this.stats(), (s) => s.months.length === 0, monthRows),
  );

  readonly runs = computed<CardState<HistoryRow[]>>(() =>
    stateOf(
      this.history(),
      (h) => h.content.length === 0,
      (h) => h.content.map(historyRow),
    ),
  );

  constructor() {
    this.statsRequests
      .pipe(
        switchMap((period) =>
          this.service.stats(period).pipe(
            map((s): FineLookupStats | null => s),
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((s) => this.stats.set(s));
    // Uma leitura por vez: "Tentar de novo" cancela a anterior, a resposta velha não sobrescreve.
    this.historyRequests
      .pipe(
        switchMap(() =>
          this.service.history(0, HISTORY_PAGE_SIZE).pipe(
            map((h): FineLookupHistoryPage | null => h),
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((h) => this.history.set(h));
  }

  load(): void {
    this.loadStats();
    this.loadHistory();
  }

  choose(period: FineLookupStatsPeriod): void {
    if (period === this.period()) return;
    this.period.set(period);
    this.loadStats();
  }

  loadStats(): void {
    this.stats.set(undefined);
    this.statsRequests.next(this.period());
  }

  loadHistory(): void {
    this.history.set(undefined);
    this.historyRequests.next();
  }
}
