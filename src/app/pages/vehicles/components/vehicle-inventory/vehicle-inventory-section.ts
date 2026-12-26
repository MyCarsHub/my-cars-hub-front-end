import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { FilterChipGroup, FilterChipOption } from '../../../../components/filter-chip-group/filter-chip-group';
import { InventoryCounters } from '../../../../components/inventory/inventory-counters';
import { InventoryRing } from '../../../../components/inventory/inventory-ring';
import { InventoryStepper, InventoryStepperResult } from '../../../../components/inventory/inventory-stepper';
import { InventoryTaskCreator } from '../../../../components/inventory/inventory-task-creator';
import { InventoryTileFilter, InventoryTileGrid } from '../../../../components/inventory/inventory-tile-grid';
import { AccessService } from '../../../../services/access.service';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryService } from '../../../../services/inventory.service';
import { NotificationService } from '../../../../services/notification.service';
import { recordRights } from '../../../../services/record-rights';
import { ROUTE_ACCESS } from '../../../../services/route-access';
import { VehicleInventory, VehicleInventoryItem } from '../../../../types/inventory.types';
import {
  INVENTORY_GROUP_LABEL,
  INVENTORY_TILE_ORDER,
  countTiles,
  lastCheck,
  lastCheckLine,
  vehicleTiles,
} from '../../../../utils/inventory-board';
import { inventoryLines } from '../../../../utils/inventory-view';
import { VehicleInventoryHistory } from './vehicle-inventory-history';
import { VehicleInventoryPhotos } from './vehicle-inventory-photos';

export { INVENTORY_UNDO_MS } from './vehicle-inventory-photos';

const SAVED = 'Inventário atualizado.';

/**
 * «Inventário» no detalhe do carro (canvas InvCel / InvDesk): o anel «6 de 10 conferidos»
 * com a última conferência, os quatro contadores e a grade de ladrilhos (faltando primeiro).
 * «Conferir agora» abre a conferência passo a passo; tocar num ladrilho confere só ele.
 */
@Component({
  selector: 'app-vehicle-inventory-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  providers: [VehicleInventoryPhotos],
  imports: [
    RouterLink,
    FilterChipGroup,
    InventoryCounters,
    InventoryRing,
    InventoryStepper,
    InventoryTileGrid,
    VehicleInventoryHistory,
  ],
  template: `
    <section class="@container flex min-w-0 flex-col gap-3" aria-labelledby="vehicle-inventory-title">
      <h2 id="vehicle-inventory-title" class="m-0 px-1.5 pt-[22px] text-sm font-semibold text-fg-muted">Inventário</h2>

      @if (loading()) {
        <div class="flex flex-col gap-3" aria-busy="true" aria-label="Carregando o inventário">
          <div class="h-[148px] rounded-2xl bg-surface animate-pulse motion-reduce:animate-none"></div>
          <div class="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
            @for (s of skeleton; track $index) {
              <div class="h-[112px] rounded-2xl bg-surface animate-pulse motion-reduce:animate-none"></div>
            }
          </div>
        </div>
      } @else if (loadError()) {
        <button type="button" (click)="load()" data-inventory-retry
          class="press press-soft flex w-full items-center gap-3 rounded-2xl bg-surface p-4 text-left
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          <span class="min-w-0">
            <b class="block text-base font-semibold text-fg">Não foi possível ler o inventário</b>
            <span class="block text-sm text-fg-subtle">Toque para tentar de novo</span>
          </span>
        </button>
      } @else if (tiles().length === 0) {
        <div class="flex flex-col items-start gap-2 rounded-2xl bg-surface p-4" data-inventory-empty>
          <p class="m-0 text-base font-semibold text-fg">Nenhum item no catálogo</p>
          @if (setsCatalogue()) {
          <p class="m-0 text-sm text-fg-subtle [text-wrap:pretty]">
            Ligue os itens que vão com cada carro (estepe, macaco, chave reserva…) para conferir aqui.
          </p>
          <a routerLink="/configuracoes/inventario"
            class="press -mx-1 inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-semibold text-primary-700 dark:text-primary-300
                   underline underline-offset-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">Abrir o catálogo</a>
          }
        </div>
      } @else {
        <div class="grid min-w-0 gap-3 @6xl:grid-cols-[280px_minmax(0,1fr)] @6xl:items-start @6xl:gap-x-6 @6xl:gap-y-4">
          <div class="flex flex-col gap-4 rounded-2xl bg-surface p-4 enter-up @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:p-6 @6xl:col-span-2"
            data-inventory-header>
            <div class="flex min-w-0 items-center gap-4">
              <app-inventory-ring [done]="counts().checked" [total]="counts().total" />
              <div class="flex min-w-0 flex-col gap-1">
                <h3 class="m-0 font-display text-lg font-semibold tracking-[-0.01em] text-fg tabular-nums @2xl:text-xl" data-inventory-summary>
                  {{ counts().checked }} de {{ counts().total }} conferidos
                </h3>
                <p class="m-0 text-sm leading-snug text-fg-subtle [text-wrap:pretty]" data-inventory-last>
                  {{ lastLine() }}@if (!readOnly()) {<span class="hidden @2xl:inline">. Toque num item para mudar só ele.</span>}
                </p>
                @if (locked()) {
                  <p class="m-0 text-sm text-fg-subtle" data-inventory-locked>Carro vendido: só leitura.</p>
                }
              </div>
            </div>
            <div class="flex gap-2 @2xl:shrink-0">
              @if (!readOnly()) {
                <button type="button" (click)="openAll()" data-inventory-edit [disabled]="saving()"
                  class="press disabled:opacity-60 inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary-500 px-5 text-base font-semibold text-white
                         hover:bg-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 @2xl:h-11 @2xl:flex-none @2xl:text-sm">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3.5 5.5l1.5 1.5l2.5 -2.5M3.5 11.5l1.5 1.5l2.5 -2.5M3.5 17.5l1.5 1.5l2.5 -2.5M11 6h9M11 12h9M11 18h9" />
                  </svg>
                  Conferir agora
                </button>
              }
              <button type="button" (click)="historyOpen.set(true)" data-inventory-history
                class="press inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-canvas px-4 text-base font-medium text-fg
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 @2xl:h-11 @2xl:text-sm"
                [class.flex-1]="readOnly()">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 7v5l3 3" />
                </svg>
                Histórico
              </button>
            </div>
          </div>

          <app-inventory-counters class="@2xl:grid-cols-4 @6xl:grid-cols-2" [counts]="counts()" />

          <div class="flex min-w-0 flex-col gap-3">
            <div class="hidden @2xl:block">
              <app-filter-chip-group ariaLabel="Mostrar" [options]="filterOptions()" [value]="filter()" (selectionChange)="filter.set($event)" />
            </div>
            <app-inventory-tile-grid [tiles]="tiles()" [filter]="filter()" [interactive]="!readOnly()" (opened)="openAt($event)" />
          </div>
        </div>
      }
    </section>

    @if (editing()) {
      <app-inventory-stepper
        [items]="stepperItems()"
        [startAt]="startAt()"
        [photos]="true"
        [photoBusy]="photos.busy()"
        [photoErrors]="photos.errors()"
        [undoPhoto]="photos.pending()?.itemId ?? null"
        [saving]="saving()"
        [saveError]="saveError()"
        [vehicleLabel]="vehicleLabel()"
        [vehicleId]="vehicleId()"
        (confirmed)="save($event)"
        (closed)="onDismiss()"
        (photoAdd)="photos.add($event)"
        (photoRemove)="photos.remove($event)"
        (photoUndo)="photos.undo()"
      />
    }

    @if (historyOpen()) {
      <app-vehicle-inventory-history [vehicleId]="vehicleId()" (closed)="historyOpen.set(false)" />
    }
  `,
})
export class VehicleInventorySection {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly tasks = inject(InventoryTaskCreator);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly photos = inject(VehicleInventoryPhotos);
  private loadSub: Subscription | null = null;
  private saveSub: Subscription | null = null;
  /** Cada leitura ou gravação ganha um número: só a resposta da mais recente vale. */
  private seq = 0;

  readonly vehicleId = input.required<string>();
  /** Carro vendido: só leitura. */
  readonly locked = input(false);
  private readonly can = recordRights('VEHICLES');
  private readonly access = inject(AccessService);
  /** Sold, or an access that does not change cars. */
  protected readonly readOnly = computed(() => this.locked() || !this.can.change());
  protected readonly setsCatalogue = computed(() => this.access.admits(ROUTE_ACCESS.settings));
  /** «Onix LT · QWE1D23»: diz a que carro a tarefa em Anotações fica vinculada. */
  readonly vehicleLabel = input<string | null>(null);

  protected readonly inventory = signal<VehicleInventory | null>(null);
  /** Lido pela sub-página: a conferência pedida pelo menu espera o inventário chegar. */
  readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly editing = signal(false);
  protected readonly startAt = signal<string | null>(null);
  protected readonly historyOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly filter = signal<InventoryTileFilter>('ALL');
  protected readonly skeleton = [0, 1, 2, 3];

  protected readonly activeItems = computed(() =>
    (this.inventory()?.items ?? []).filter((i) => i.itemActive),
  );
  protected readonly tiles = computed(() => vehicleTiles(this.inventory()?.items ?? []));
  protected readonly counts = computed(() => countTiles(this.tiles()));
  protected readonly lastLine = computed(() => lastCheckLine(lastCheck(this.inventory()?.items ?? [])));
  protected readonly stepperItems = computed(() => this.photos.visible(this.activeItems()));
  protected readonly filterOptions = computed<FilterChipOption<InventoryTileFilter>[]>(() => {
    const c = this.counts();
    const n = { MISSING: c.missing, DAMAGED: c.damaged, TODO: c.todo, PRESENT: c.present };
    return [
      { value: 'ALL', label: 'Todos', count: c.total },
      ...INVENTORY_TILE_ORDER.map((s) => ({ value: s, label: INVENTORY_GROUP_LABEL[s], count: n[s] })),
    ];
  });

  constructor() {
    this.photos.bind(() => this.vehicleId(), (id, fn) => this.patchItem(id, fn));
    effect(() => {
      this.vehicleId();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    // Trocou de carro no meio da leitura ou da gravação: a resposta velha não sobrescreve a nova.
    this.loadSub?.unsubscribe();
    this.saveSub?.unsubscribe();
    this.saving.set(false);
    const seq = ++this.seq;
    this.loadSub = this.api
      .vehicle(this.vehicleId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          if (seq !== this.seq) return;
          this.inventory.set(inv);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadError.set(true);
        },
      });
  }

  /** Também chamado pelo menu do detalhe: carregando ou travado (vendido), não abre. */
  openAll(): void {
    if (this.loading() || this.readOnly()) return;
    this.open(null);
  }

  protected openAt(itemId: string): void {
    // Ladrilho de item desligado no catálogo: só mostra, não confere.
    if (!this.activeItems().some((i) => i.itemId === itemId)) return;
    this.open(itemId);
  }

  private open(startAt: string | null): void {
    // Uma gravação ainda no ar: abrir de novo partiria de um estado que vai mudar.
    if (this.saving()) return;
    this.startAt.set(startAt);
    this.saveError.set(null);
    this.photos.reset();
    this.editing.set(true);
  }

  protected save(result: InventoryStepperResult): void {
    if (this.saving()) return;
    const vehicleId = this.vehicleId();
    const items = inventoryLines(this.activeItems(), result.draft, true);
    if (items.length === 0) {
      this.photos.commit(true);
      this.editing.set(false);
      // Nada mudou no inventário: o aviso é só o da tarefa, quando ela foi pedida.
      if (result.createTask) this.tasks.create(result.taskItems, result.draft, vehicleId, 'MANUAL', '');
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    const seq = ++this.seq;
    this.saveSub = this.api
      .update(vehicleId, { source: 'MANUAL', rentalId: null, inspectionId: null, items })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          if (seq !== this.seq || vehicleId !== this.vehicleId()) return;
          this.inventory.set(inv);
          this.saving.set(false);
          this.photos.commit(true);
          this.editing.set(false);
          if (result.createTask) this.tasks.create(result.taskItems, result.draft, vehicleId, 'MANUAL', SAVED);
          else this.notify.success(SAVED);
        },
        error: (err: unknown) => {
          if (seq !== this.seq) return;
          this.apiErrors.claim(err);
          this.saving.set(false);
          this.saveError.set(this.apiErrors.messageFor(err, 'Não foi possível salvar o inventário.'));
        },
      });
  }

  /**
   * Cancelar, X, Esc ou fundo: o que foi marcado é descartado (só Concluir/Salvar grava). As
   * fotos já subiram na hora; a remoção que esperava o «Desfazer» é confirmada agora.
   */
  protected onDismiss(): void {
    this.photos.commit(true);
    this.editing.set(false);
  }

  private patchItem(itemId: string, fn: (i: VehicleInventoryItem) => VehicleInventoryItem): void {
    this.inventory.update((inv) =>
      inv ? { ...inv, items: inv.items.map((i) => (i.itemId === itemId ? fn(i) : i)) } : inv,
    );
  }
}
