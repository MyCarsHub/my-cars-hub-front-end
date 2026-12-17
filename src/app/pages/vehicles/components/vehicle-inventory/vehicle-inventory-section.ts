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

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { ListChevron, ListGroup, ListRow } from '../../../../components/core/list-group/list-group';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import {
  InventoryChecklist,
  InventoryPhotoAdd,
  InventoryPhotoRemove,
} from '../../../../components/inventory/inventory-checklist';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryService } from '../../../../services/inventory.service';
import { NotificationService } from '../../../../services/notification.service';
import { VehicleInventory, VehicleInventoryItem } from '../../../../types/inventory.types';
import {
  InventoryDraft,
  draftFromItems,
  inventoryLines,
  inventoryStatusChip,
} from '../../../../utils/inventory-view';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { VehicleInventoryHistory } from './vehicle-inventory-history';

/**
 * «Inventário» no detalhe do carro: o que vai com ele (estepe, macaco, chave reserva...), o
 * estado de cada item e as fotos. «Conferir itens» abre a lista inteira para editar em lote;
 * «Histórico» mostra cada mudança, de quem e de onde veio (manual, aluguel, vistoria).
 */
@Component({
  selector: 'app-vehicle-inventory-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  imports: [
    ListGroup,
    ListRow,
    ListChevron,
    StatusChip,
    VehicleIcon,
    AlertBanner,
    BottomSheet,
    InventoryChecklist,
    VehicleInventoryHistory,
  ],
  template: `
    <app-list-group heading="Inventário">
      <span groupNote class="pb-2 px-1.5 text-[13px] text-fg-muted tabular-nums" data-inventory-summary>{{ summary() }}</span>
      @if (loading()) {
        <div appListRow aria-busy="true"><span class="t"><small>Carregando os itens…</small></span></div>
      } @else if (loadError()) {
        <button type="button" appListRow (click)="load()" data-inventory-retry>
          <span class="tile alert" aria-hidden="true"><app-vehicle-icon name="alert" /></span>
          <span class="t"><b>Não foi possível ler o inventário</b><small>Toque para tentar de novo</small></span>
        </button>
      } @else {
        @for (item of shown(); track item.itemId) {
          @let chip = chipOf(item);
          <div appListRow inset data-inventory-item>
            <span class="t">
              <b>{{ item.name }}</b>
              @if (item.note) { <small>{{ item.note }}</small> }
            </span>
            @if (item.status && item.status !== 'MISSING') {
              <span class="text-sm text-fg-soft tabular-nums">{{ item.quantity }}×</span>
            }
            <app-status-chip size="sm" [tone]="chip.tone">{{ chip.label }}</app-status-chip>
          </div>
        }
        @if (!locked()) {
          <button type="button" appListRow (click)="openEdit()" data-inventory-edit>
            <span class="tile" aria-hidden="true"><app-vehicle-icon name="check" /></span>
            <span class="t"><b>Conferir itens</b><small>Estado, quantidade, observação e foto</small></span>
            <app-list-chevron />
          </button>
        }
        <button type="button" appListRow (click)="historyOpen.set(true)" data-inventory-history>
          <span class="tile" aria-hidden="true"><app-vehicle-icon name="clock" /></span>
          <span class="t"><b>Histórico</b><small>Cada mudança, com data e quem fez</small></span>
          <app-list-chevron />
        </button>
      }
    </app-list-group>

    @if (editing()) {
      <app-bottom-sheet title="Conferir itens" size="lg" [busy]="saving()" [quietScroll]="true" (closed)="editing.set(false)">
        @if (saveError(); as message) {
          <div class="mb-4"><app-alert-banner variant="error" [message]="message" /></div>
        }
        <app-inventory-checklist
          [items]="activeItems()"
          [draft]="draft()"
          [photos]="true"
          [photoBusy]="photoBusy()"
          [disabled]="saving()"
          (draftChange)="draft.set($event)"
          (photoAdd)="addPhoto($event)"
          (photoRemove)="removePhoto($event)"
        />
        <div sheetFooter class="flex flex-col-reverse lg:flex-row gap-3 lg:justify-end">
          <button type="button" (click)="editing.set(false)" [disabled]="saving()"
            class="min-h-12 px-5 rounded-xl text-fg-soft font-semibold hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
            Cancelar
          </button>
          <button type="button" data-inventory-save (click)="save()" [disabled]="saving()"
            class="min-h-12 px-6 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold transition-[scale] active:scale-[0.97]
                   disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
            {{ saving() ? 'Salvando…' : 'Salvar' }}
          </button>
        </div>
      </app-bottom-sheet>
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
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();
  /** Carro vendido: só leitura. */
  readonly locked = input(false);

  protected readonly inventory = signal<VehicleInventory | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly editing = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly photoBusy = signal<string | null>(null);
  protected readonly draft = signal<InventoryDraft>({});

  /** Itens desligados no catálogo só aparecem se já tinham estado neste carro. */
  protected readonly shown = computed(() =>
    (this.inventory()?.items ?? []).filter((i) => i.itemActive || i.status !== null),
  );
  protected readonly activeItems = computed(() =>
    (this.inventory()?.items ?? []).filter((i) => i.itemActive),
  );
  protected readonly summary = computed(() => {
    const inv = this.inventory();
    if (!inv) return '';
    const total = this.activeItems().length;
    const parts = [`${inv.checkedCount} de ${total} conferidos`];
    if (inv.missingCount > 0) parts.push(`${inv.missingCount} faltando`);
    if (inv.damagedCount > 0) parts.push(`${inv.damagedCount} avariado${inv.damagedCount === 1 ? '' : 's'}`);
    return parts.join(' · ');
  });

  constructor() {
    effect(() => {
      this.vehicleId();
      untracked(() => this.load());
    });
  }

  protected chipOf(item: VehicleInventoryItem) {
    return inventoryStatusChip(item.status);
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api
      .vehicle(this.vehicleId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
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

  protected openEdit(): void {
    this.draft.set(draftFromItems(this.activeItems()));
    this.saveError.set(null);
    this.editing.set(true);
  }

  protected save(): void {
    if (this.saving()) return;
    const items = inventoryLines(this.activeItems(), this.draft(), true);
    if (items.length === 0) {
      this.editing.set(false);
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.api
      .update(this.vehicleId(), { source: 'MANUAL', rentalId: null, inspectionId: null, items })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          this.inventory.set(inv);
          this.saving.set(false);
          this.editing.set(false);
          this.notify.success('Inventário atualizado.');
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.saving.set(false);
          this.saveError.set(this.apiErrors.messageFor(err, 'Não foi possível salvar o inventário.'));
        },
      });
  }

  protected addPhoto(ev: InventoryPhotoAdd): void {
    this.photoBusy.set(ev.itemId);
    this.api
      .uploadPhoto(this.vehicleId(), ev.itemId, ev.file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (photo) => {
          this.photoBusy.set(null);
          this.patchItem(ev.itemId, (i) => ({ ...i, photos: [...i.photos, photo] }));
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.photoBusy.set(null);
          this.saveError.set(this.apiErrors.messageFor(err, 'Não foi possível enviar a foto.'));
        },
      });
  }

  protected removePhoto(ev: InventoryPhotoRemove): void {
    this.photoBusy.set(ev.itemId);
    this.api
      .deletePhoto(this.vehicleId(), ev.itemId, ev.photoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.photoBusy.set(null);
          this.patchItem(ev.itemId, (i) => ({ ...i, photos: i.photos.filter((p) => p.id !== ev.photoId) }));
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.photoBusy.set(null);
          this.saveError.set(this.apiErrors.messageFor(err, 'Não foi possível remover a foto.'));
        },
      });
  }

  private patchItem(itemId: string, fn: (i: VehicleInventoryItem) => VehicleInventoryItem): void {
    this.inventory.update((inv) =>
      inv ? { ...inv, items: inv.items.map((i) => (i.itemId === itemId ? fn(i) : i)) } : inv,
    );
  }
}
