import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { InventoryService } from '../../services/inventory.service';
import { OwnerAreaInventoryItem } from '../../types/inventory.types';
import { inventoryStamp, inventoryStatusChip } from '../../utils/inventory-view';

/**
 * Itens do carro na área do proprietário: só leitura, sem observação nem foto (o backend não
 * manda). Abre sob demanda para não carregar o inventário de todos os carros de uma vez.
 */
@Component({
  selector: 'app-owner-car-inventory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  host: { class: 'block' },
  template: `
    <button type="button" data-owner-inventory-toggle
      class="flex w-full min-h-11 items-center justify-between gap-3 px-4 text-left text-sm font-semibold text-fg-body
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded-xl"
      [attr.aria-expanded]="open()" [attr.aria-controls]="panelId()" (click)="toggle()">
      Itens do carro
      <span class="flex items-center gap-2 text-fg-subtle tabular-nums font-normal">
        {{ summary() }}
        <svg viewBox="0 0 20 20" class="size-4 transition-transform duration-200 ease-out motion-reduce:transition-none"
          [class.rotate-180]="open()" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 5 5 5-5" /></svg>
      </span>
    </button>
    @if (open()) {
      <div [id]="panelId()" class="px-4 pb-4 fade-in" data-owner-inventory>
        @if (loading()) {
          <p class="m-0 text-sm text-fg-soft" aria-live="polite">Carregando…</p>
        } @else if (error()) {
          <p class="m-0 text-sm text-fg-soft">
            Não conseguimos carregar os itens.
            <button type="button" class="ml-1 min-h-11 underline font-semibold" (click)="load()">Tentar de novo</button>
          </p>
        } @else if (items().length === 0) {
          <p class="m-0 text-sm text-fg-soft">A locadora ainda não conferiu os itens deste carro.</p>
        } @else {
          <ul class="m-0 list-none p-0 flex flex-col gap-3">
            @for (row of rows(); track row.itemId) {
              <li class="flex items-center justify-between gap-3" data-owner-inventory-item>
                <span class="min-w-0">
                  <span class="block text-sm font-medium text-fg">{{ row.name }}</span>
                  @if (row.when) { <span class="block text-xs text-fg-subtle tabular-nums">{{ row.when }}</span> }
                </span>
                <span class="flex shrink-0 items-center gap-2">
                  @if (row.quantity !== null) { <span class="text-sm text-fg-soft tabular-nums">{{ row.quantity }}×</span> }
                  <app-status-chip size="sm" [tone]="row.chip.tone">{{ row.chip.label }}</app-status-chip>
                </span>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class OwnerCarInventory {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();

  protected readonly open = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);
  protected readonly items = signal<OwnerAreaInventoryItem[]>([]);
  private readonly loaded = signal(false);

  protected readonly panelId = computed(() => `owner-inventory-${this.vehicleId()}`);
  protected readonly rows = computed(() =>
    this.items().map((i) => ({
      itemId: i.itemId,
      name: i.name,
      quantity: i.status === 'MISSING' ? null : i.quantity,
      chip: inventoryStatusChip(i.status),
      when: i.updatedAt ? `Conferido em ${inventoryStamp(i.updatedAt)}` : null,
    })),
  );
  protected readonly summary = computed(() => {
    if (!this.loaded() || this.loading()) return this.open() ? '' : 'Ver';
    const missing = this.items().filter((i) => i.status === 'MISSING').length;
    const damaged = this.items().filter((i) => i.status === 'DAMAGED').length;
    const parts: string[] = [];
    if (missing > 0) parts.push(`${missing} faltando`);
    if (damaged > 0) parts.push(`${damaged} avariado${damaged === 1 ? '' : 's'}`);
    return parts.join(' · ');
  });

  protected toggle(): void {
    this.open.update((v) => !v);
    if (this.open() && !this.loaded()) this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.api
      .ownerVehicle(this.vehicleId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.loaded.set(true);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}
