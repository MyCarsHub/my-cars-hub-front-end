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
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { InventoryIcon } from '../../../../components/inventory/inventory-icon';
import { InventoryService } from '../../../../services/inventory.service';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryEvent, InventoryStatus } from '../../../../types/inventory.types';
import { INVENTORY_CHIP_CLASS, INVENTORY_TILE_LABEL, inventoryDay } from '../../../../utils/inventory-board';
import {
  INVENTORY_SOURCE_LABEL,
  inventoryEventChange,
  inventoryStamp,
} from '../../../../utils/inventory-view';

export const INVENTORY_HISTORY_PAGE = 20;

interface StateChip {
  readonly label: string;
  readonly cls: string;
  /** «1×» ao lado do chip; nada quando falta. */
  readonly qty: string | null;
}

interface HistoryRow {
  readonly id: string;
  readonly item: string;
  readonly before: StateChip;
  readonly after: StateChip;
  /** Só a observação mudou: sem chips, a frase diz isso. */
  readonly noteOnly: boolean;
  /** «presente (1) → faltando», para leitor de tela. */
  readonly change: string;
  readonly note: string | null;
  readonly meta: string;
}

interface HistoryDay {
  readonly day: string;
  readonly rows: readonly HistoryRow[];
}

function chip(status: InventoryStatus | null, quantity: number | null): StateChip {
  const state = status ?? 'TODO';
  return {
    label: status ? INVENTORY_TILE_LABEL[state] : 'Não conferido',
    cls: INVENTORY_CHIP_CLASS[state],
    qty: status && status !== 'MISSING' && quantity !== null ? `${quantity}×` : null,
  };
}

/** Linha do tempo do inventário do carro, por dia, mais recente primeiro, 20 por página. */
@Component({
  selector: 'app-vehicle-inventory-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, StatusChip, InventoryIcon],
  template: `
    <app-bottom-sheet title="Histórico do inventário" subtitle="Cada mudança, com quando, de onde e quem fez" [quietScroll]="true" (closed)="closed.emit()">
      @if (error(); as message) {
        <app-alert-banner variant="error" [message]="message" />
        <button type="button" data-history-retry
          class="press mt-3 mb-5 min-h-11 rounded-full bg-canvas px-4 text-sm font-semibold text-fg
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="loading()" (click)="loadMore()">
          {{ loading() ? 'Carregando…' : 'Tentar de novo' }}
        </button>
      }
      @if (days().length === 0 && !loading() && !error()) {
        <p class="m-0 rounded-2xl bg-canvas px-4 py-6 text-center text-[15px] text-fg-soft" data-history-empty>Nenhuma mudança registrada ainda.</p>
      }
      <div class="flex flex-col gap-6">
        @for (d of days(); track d.day) {
          <section class="flex flex-col gap-3" [attr.aria-label]="d.day">
            <h3 class="m-0 text-[13px] font-semibold text-fg-muted" aria-hidden="true">{{ d.day }}</h3>
            <ol class="m-0 flex list-none flex-col gap-4 p-0">
              @for (r of d.rows; track r.id) {
                <li class="flex items-start gap-3 enter-up" [style.--stagger-i]="$index" data-history-row>
                  <span class="inline-grid size-11 shrink-0 place-items-center rounded-full bg-canvas text-fg-soft" aria-hidden="true">
                    <app-inventory-icon [name]="r.item" [size]="20" />
                  </span>
                  <div class="flex min-w-0 flex-1 flex-col gap-1.5">
                    <p class="m-0 text-[15px] font-semibold text-fg [overflow-wrap:anywhere]">{{ r.item }}</p>
                    @if (r.noteOnly) {
                      <p class="m-0 text-sm text-fg-soft">Observação alterada</p>
                    } @else {
                      <p class="m-0 sr-only">{{ r.change }}</p>
                      <p class="m-0 flex flex-wrap items-center gap-1.5" aria-hidden="true" data-history-change>
                        <app-status-chip size="sm" [colorClass]="r.before.cls">{{ r.before.label }}</app-status-chip>
                        @if (r.before.qty) { <span class="text-xs font-semibold text-fg-subtle tabular-nums">{{ r.before.qty }}</span> }
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-fg-subtle"><path d="M5 12h14M13 6l6 6l-6 6" /></svg>
                        <app-status-chip size="sm" [colorClass]="r.after.cls">{{ r.after.label }}</app-status-chip>
                        @if (r.after.qty) { <span class="text-xs font-semibold text-fg-subtle tabular-nums">{{ r.after.qty }}</span> }
                      </p>
                    }
                    @if (r.note) {
                      <p class="m-0 text-sm text-fg-soft [text-wrap:pretty]">«{{ r.note }}»</p>
                    }
                    <p class="m-0 text-[13px] text-fg-subtle tabular-nums">{{ r.meta }}</p>
                  </div>
                </li>
              }
            </ol>
          </section>
        }
      </div>
      @if (hasMore() && !error()) {
        <button type="button" data-history-more
          class="press mt-6 min-h-12 w-full rounded-full bg-canvas text-base font-semibold text-fg
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="loading()" (click)="loadMore()">
          {{ loading() ? 'Carregando…' : 'Ver mais' }}
        </button>
      } @else if (loading()) {
        <div class="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
          @for (s of skeleton; track $index) {
            <div class="flex items-start gap-3">
              <span class="size-11 shrink-0 rounded-full bg-placeholder-fill animate-pulse motion-reduce:animate-none"></span>
              <span class="h-14 flex-1 rounded-xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"></span>
            </div>
          }
        </div>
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
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly skeleton = [0, 1, 2];

  protected readonly hasMore = computed(() => this.events().length < this.total());
  protected readonly days = computed<HistoryDay[]>(() => {
    const out: { day: string; rows: HistoryRow[] }[] = [];
    for (const e of this.events()) {
      const change = inventoryEventChange(e);
      const time = inventoryStamp(e.createdAt).split(' · ')[1] ?? '';
      const row: HistoryRow = {
        id: e.id,
        item: e.itemName,
        before: chip(e.oldStatus, e.oldQuantity),
        after: chip(e.newStatus, e.newQuantity),
        noteOnly: change === 'Observação alterada',
        change,
        note: e.newNote !== e.oldNote ? e.newNote : null,
        meta: [time, INVENTORY_SOURCE_LABEL[e.source], e.actorName].filter(Boolean).join(' · '),
      };
      const day = inventoryDay(e.createdAt) || 'Sem data';
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(row);
      else out.push({ day, rows: [row] });
    }
    return out;
  });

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
