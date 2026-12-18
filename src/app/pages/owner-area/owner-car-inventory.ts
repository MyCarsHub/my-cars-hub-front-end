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

import { InventoryTileGrid } from '../../components/inventory/inventory-tile-grid';
import { ApiErrorService } from '../../services/api-error.service';
import { InventoryService } from '../../services/inventory.service';
import { OwnerAreaInventoryItem } from '../../types/inventory.types';
import { countTiles, inventoryDay, ownerTiles } from '../../utils/inventory-board';

/**
 * Itens do carro na área do proprietário: só leitura, sem observação nem foto (o backend não
 * manda). Abre sob demanda para não carregar o inventário de todos os carros de uma vez.
 */
@Component({
  selector: 'app-owner-car-inventory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InventoryTileGrid],
  host: { class: 'block' },
  template: `
    <button type="button" data-owner-inventory-toggle
      class="press press-soft flex w-full min-h-12 items-center justify-between gap-3 rounded-xl px-4 text-left text-sm font-semibold text-fg-body
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      [attr.aria-expanded]="open()" [attr.aria-controls]="panelId()" (click)="toggle()">
      <span class="flex items-center gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-fg-subtle" aria-hidden="true">
          <path d="M3.5 5.5l1.5 1.5l2.5 -2.5M3.5 11.5l1.5 1.5l2.5 -2.5M3.5 17.5l1.5 1.5l2.5 -2.5M11 6h9M11 12h9M11 18h9" />
        </svg>
        Itens do carro
      </span>
      <span class="flex items-center gap-2 text-fg-subtle tabular-nums font-normal">
        {{ summary() }}
        <svg viewBox="0 0 20 20" class="size-4 transition-transform duration-200 ease-out motion-reduce:transition-none"
          [class.rotate-180]="open()" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 5 5 5-5" /></svg>
      </span>
    </button>
    @if (open()) {
      <div [id]="panelId()" class="flex flex-col gap-3 px-4 pb-4 fade-in" data-owner-inventory>
        @if (loading()) {
          <div class="grid grid-cols-2 gap-3" aria-busy="true" aria-label="Carregando os itens">
            @for (s of skeleton; track $index) {
              <div class="h-[112px] rounded-2xl bg-canvas animate-pulse motion-reduce:animate-none"></div>
            }
          </div>
        } @else if (error()) {
          <p class="m-0 text-sm text-fg-soft">
            Não conseguimos carregar os itens.
            <button type="button" class="ml-1 min-h-11 underline font-semibold" (click)="load()">Tentar de novo</button>
          </p>
        } @else if (items().length === 0) {
          <p class="m-0 rounded-2xl bg-canvas p-4 text-sm text-fg-soft">A locadora ainda não conferiu os itens deste carro.</p>
        } @else {
          <p class="m-0 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1 text-[13px] text-fg-subtle" data-owner-inventory-head>
            <span class="font-semibold text-fg-soft tabular-nums">{{ counts().checked }} de {{ counts().total }} conferidos</span>
            @if (lastLine(); as last) { <span class="tabular-nums">{{ last }}</span> }
          </p>
          <app-inventory-tile-grid [tiles]="tiles()" surface="inset" />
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
  protected readonly skeleton = [0, 1, 2, 3];
  protected readonly tiles = computed(() => ownerTiles(this.items()));
  protected readonly counts = computed(() => countTiles(this.tiles()));
  /** A conferência mais recente entre os itens. */
  protected readonly lastLine = computed(() => {
    const latest = this.items()
      .map((i) => i.updatedAt)
      .filter((d): d is string => !!d)
      .sort()
      .at(-1);
    return latest ? `Conferido em ${inventoryDay(latest)}` : null;
  });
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
