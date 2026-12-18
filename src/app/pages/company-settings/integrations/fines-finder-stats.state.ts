import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';

import { FineLookupService } from '../../../services/fine-lookup.service';
import type {
  FineLookupHistoryItem,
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

/** Uma página das últimas buscas como chegou (`null` = falhou), com o número pedido. */
type PageRead = { readonly page: number; readonly h: FineLookupHistoryPage | null };

/** A avulsa pelo `runId`; a passada automática é uma por dia. */
function historyIdentity(item: FineLookupHistoryItem): string {
  return item.runId ?? `${item.kind}-${item.day}`;
}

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
  /** "Ver mais" lendo a próxima página; as linhas já lidas ficam na tela. */
  readonly loadingMore = signal(false);
  /** A última página pedida pelo "Ver mais" falhou: o botão segue para tentar de novo. */
  readonly moreFailed = signal(false);

  private readonly statsRequests = new Subject<FineLookupStatsPeriod>();
  /** O número da página: 0 recomeça a lista, as outras somam no fim. */
  private readonly historyRequests = new Subject<number>();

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

  /** Ainda há buscas no servidor além das lidas (o `total` vem com cada página). */
  readonly hasMore = computed(() => {
    const h = this.history();
    return !!h && h.content.length < h.total;
  });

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
    // Uma leitura por vez: "Tentar de novo" cancela a anterior (e um "Ver mais" em curso), a
    // resposta velha não sobrescreve.
    this.historyRequests
      .pipe(
        switchMap((page) =>
          this.service.history(page, HISTORY_PAGE_SIZE).pipe(
            map((h): PageRead => ({ page, h })),
            catchError(() => of<PageRead>({ page, h: null })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ page, h }) => (page === 0 ? this.history.set(h) : this.appendPage(h)));
  }

  /** Próxima página: as linhas novas vão para o fim; a falha não apaga as que já estão. */
  loadMore(): void {
    const h = this.history();
    if (!h || this.loadingMore() || !this.hasMore()) return;
    this.loadingMore.set(true);
    this.moreFailed.set(false);
    this.historyRequests.next(Math.ceil(h.content.length / HISTORY_PAGE_SIZE));
  }

  private appendPage(next: FineLookupHistoryPage | null): void {
    this.loadingMore.set(false);
    if (!next) {
      this.moreFailed.set(true);
      return;
    }
    // Página vazia antes do total: o servidor não tem mais nada, o botão some. A página vem por
    // posição: uma busca nova entre as páginas empurra a última linha para a seguinte, então a
    // linha que já está na tela não entra de novo.
    this.history.update((h) => {
      if (!h) return next;
      const seen = new Set(h.content.map(historyIdentity));
      const fresh = next.content.filter((i) => !seen.has(historyIdentity(i)));
      return {
        ...next,
        content: [...h.content, ...fresh],
        total: next.content.length > 0 ? next.total : h.content.length,
      };
    });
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
    this.loadingMore.set(false);
    this.moreFailed.set(false);
    this.historyRequests.next(0);
  }
}
