import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { EVERY_PAGE_SIZE, everyPage } from '../../../components/lists/every-page';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import type { DriverFine } from '../../../types/driver-fine.types';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import {
  FINE_TABS,
  type FineOrder,
  type FineTab,
  fineKpis,
  inTab,
  matchesFine,
  orderFines,
} from './own-fines.model';

const PAGE_SIZE = 10;

/** All the fines of his car, and what the toolbar narrows. Provided by the page. */
@Injectable()
export class OwnFinesStore {
  private readonly api = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  readonly today = inject(DRIVER_FINANCE_TODAY)();

  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  readonly failure = signal<string | null>(null);
  /** The list on screen is from before the last change: the read after it failed. */
  readonly stale = signal(false);
  readonly fines = signal<readonly DriverFine[]>([]);
  readonly query = signal('');
  readonly tab = signal<FineTab>('ALL');
  readonly order = signal<FineOrder>('NEW');
  private readonly asked = signal(0);

  readonly filtered = computed(() => this.query().trim() !== '' || this.tab() !== 'ALL');
  readonly firstUse = computed(() => this.state() === 'ready' && !this.fines().length);
  private readonly found = computed(() =>
    orderFines(
      this.fines().filter((fine) => inTab(fine, this.tab()) && matchesFine(fine, this.query())),
      this.order(),
    ),
  );
  readonly total = computed(() => this.found().length);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  readonly page = computed(() => Math.min(this.asked(), this.pages() - 1));
  readonly rows = computed(() =>
    this.found().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE),
  );
  readonly kpis = computed(() => fineKpis(this.fines(), this.today));
  readonly tabs = computed(() =>
    tabsWithCounts(
      FINE_TABS,
      (tab) => this.fines().filter((fine) => inTab(fine, tab)).length,
      this.state() === 'ready' && !this.query().trim(),
    ),
  );

  load(): void {
    this.state.set('loading');
    this.read();
  }

  /** After a change: what is on screen stays until the new list arrives. */
  refresh(): void {
    this.read();
  }

  search(text: string): void {
    this.query.set(text);
    this.asked.set(0);
  }

  show(tab: FineTab): void {
    this.tab.set(tab);
    this.asked.set(0);
  }

  sort(order: FineOrder): void {
    this.order.set(order);
    this.asked.set(0);
  }

  goTo(page: number): void {
    this.asked.set(page);
  }

  clear(): void {
    this.search('');
    this.show('ALL');
  }

  private read(): void {
    everyPage((page) => this.api.list(page, EVERY_PAGE_SIZE))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ content }) => {
          this.fines.set(content);
          this.stale.set(false);
          this.state.set('ready');
        },
        error: (err: unknown) => {
          const text = this.apiErrors.messageFor(err, 'Não foi possível carregar suas multas.');
          if (this.state() === 'ready') {
            this.stale.set(true);
            return;
          }
          this.failure.set(text);
          this.state.set('error');
        },
      });
  }
}
