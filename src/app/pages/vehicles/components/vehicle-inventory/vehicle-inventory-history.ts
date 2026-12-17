import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryService } from '../../../../services/inventory.service';
import { InventoryEvent } from '../../../../types/inventory.types';
import {
  INVENTORY_SOURCE_LABEL,
  inventoryEventChange,
  inventoryStamp,
} from '../../../../utils/inventory-view';

export const INVENTORY_HISTORY_PAGE = 20;

interface HistoryRow {
  id: string;
  item: string;
  change: string;
  note: string | null;
  meta: string;
}

/** Linha do tempo do inventário do carro, mais recente primeiro, 20 por página. */
@Component({
  selector: 'app-vehicle-inventory-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner],
  template: `
    <app-bottom-sheet title="Histórico do inventário" [quietScroll]="true" (closed)="closed.emit()">
      @if (error(); as message) {
        <app-alert-banner variant="error" [message]="message" />
        <button type="button" data-history-retry
          class="mt-3 mb-5 min-h-11 px-4 rounded-xl border border-edge-field bg-surface text-sm font-semibold text-fg-body press
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="loading()" (click)="loadMore()">
          {{ loading() ? 'Carregando…' : 'Tentar de novo' }}
        </button>
      }
      @if (rows().length === 0 && !loading() && !error()) {
        <p class="m-0 text-base text-fg-soft" data-history-empty>Nenhuma mudança registrada ainda.</p>
      }
      <ol class="m-0 list-none p-0 flex flex-col gap-5" aria-label="Mudanças do inventário">
        @for (r of rows(); track r.id) {
          <li class="flex flex-col gap-0.5 enter-up" [style.--stagger-i]="$index % pageSize" data-history-row>
            <p class="m-0 text-base font-semibold text-fg">{{ r.item }}</p>
            <p class="m-0 text-base text-fg-body">{{ r.change }}</p>
            @if (r.note) {
              <p class="m-0 text-sm text-fg-soft text-pretty">«{{ r.note }}»</p>
            }
            <p class="m-0 text-sm text-fg-subtle tabular-nums">{{ r.meta }}</p>
          </li>
        }
      </ol>
      @if (hasMore() && !error()) {
        <button type="button" data-history-more
          class="mt-5 w-full min-h-12 rounded-xl bg-surface-muted text-base font-semibold text-fg-body
                 press disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="loading()" (click)="loadMore()">
          {{ loading() ? 'Carregando…' : 'Ver mais' }}
        </button>
      } @else if (loading()) {
        <p class="m-0 text-base text-fg-soft" aria-live="polite">Carregando…</p>
      }
    </app-bottom-sheet>
  `,
})
export class VehicleInventoryHistory implements OnInit {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();
  readonly closed = output<void>();

  private readonly events = signal<InventoryEvent[]>([]);
  private readonly page = signal(-1);
  private readonly total = signal(0);
  protected readonly pageSize = INVENTORY_HISTORY_PAGE;
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly hasMore = computed(() => this.events().length < this.total());
  protected readonly rows = computed<HistoryRow[]>(() =>
    this.events().map((e) => ({
      id: e.id,
      item: e.itemName,
      change: inventoryEventChange(e),
      note: e.newNote !== e.oldNote ? e.newNote : null,
      meta: [inventoryStamp(e.createdAt), INVENTORY_SOURCE_LABEL[e.source], e.actorName]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  ngOnInit(): void {
    this.loadMore();
  }

  protected loadMore(): void {
    if (this.loading()) return;
    const next = this.page() + 1;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .history(this.vehicleId(), next, INVENTORY_HISTORY_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.events.update((list) => [...list, ...res.content]);
          this.total.set(res.total);
          this.page.set(next);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o histórico.'));
        },
      });
  }
}
