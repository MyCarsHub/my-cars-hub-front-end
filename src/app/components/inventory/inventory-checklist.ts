import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { InventoryPhoto, InventoryStatus, VehicleInventoryItem } from '../../types/inventory.types';
import {
  INVENTORY_STATUS_OPTIONS,
  InventoryDraft,
  InventoryDraftLine,
  clampQuantity,
  withStatus,
} from '../../utils/inventory-view';
import { PHOTO_ACCEPT } from '../documents/document-file-rules';
import { FilterChipGroup, FilterChipOption } from '../filter-chip-group/filter-chip-group';

export interface InventoryPhotoAdd {
  itemId: string;
  file: File;
}

export interface InventoryPhotoRemove {
  itemId: string;
  photoId: string;
}

/** Mesmo contorno do campo de quantidade ao lado: no escuro o cartão e o fundo do botão são iguais. */
const STEP =
  'inline-flex size-11 items-center justify-center rounded-xl border border-edge-field bg-surface ' +
  'text-lg font-semibold text-fg-body press disabled:opacity-40 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

/** Limite do backend (`VehicleInventoryPhotoService.MAX_PHOTOS_PER_ITEM`). */
export const INVENTORY_MAX_PHOTOS = 5;

/**
 * Lista de conferência do inventário, editada em lote: um estado por item (chips Presente,
 * Faltando, Avariado), a quantidade, uma observação e, no carro, as fotos. Não grava nada: quem
 * usa recebe o rascunho em `draftChange` e decide quando salvar.
 */
@Component({
  selector: 'app-inventory-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilterChipGroup],
  template: `
    <ul class="m-0 list-none p-0 flex flex-col gap-6" aria-label="Itens do carro">
      @for (item of items(); track item.itemId) {
        @let line = lineOf(item);
        <li class="flex flex-col gap-3" data-inventory-row [attr.data-item]="item.itemId">
          <div class="flex items-baseline justify-between gap-3">
            <p class="m-0 text-base font-semibold text-fg" [id]="'inv-name-' + item.itemId">{{ item.name }}</p>
            @if (!line.status) {
              <span class="text-sm text-fg-subtle" data-inventory-unchecked>Falta conferir</span>
            }
          </div>

          <app-filter-chip-group
            [options]="statusOptions"
            [value]="line.status ?? noStatus"
            [ariaLabel]="'Estado de ' + item.name"
            (selectionChange)="pick(item, $event)"
          />

          <div class="flex flex-wrap items-end gap-4">
            @if (line.status && line.status !== 'MISSING') {
              <div class="flex flex-col gap-1">
                <span class="text-sm text-fg-soft" [id]="'inv-qty-' + item.itemId">Quantidade</span>
                <div class="flex items-center gap-2" role="group" [attr.aria-labelledby]="'inv-qty-' + item.itemId">
                  <button type="button" [class]="stepClass" [disabled]="disabled() || line.quantity <= 0"
                    [attr.aria-label]="'Menos um: ' + item.name" (click)="setQuantity(item, line.quantity - 1)">−</button>
                  <input type="number" inputmode="numeric" min="0" max="99" data-inventory-qty
                    class="w-16 rounded-xl border border-edge-field bg-surface px-2 py-2.5 text-center text-base tabular-nums text-fg"
                    [value]="line.quantity" [disabled]="disabled()"
                    [attr.aria-label]="'Quantidade de ' + item.name"
                    (change)="onQuantityInput(item, $event)" />
                  <button type="button" [class]="stepClass" [disabled]="disabled() || line.quantity >= 99"
                    [attr.aria-label]="'Mais um: ' + item.name" (click)="setQuantity(item, line.quantity + 1)">+</button>
                </div>
              </div>
            }
            <label class="flex min-w-0 flex-1 basis-56 flex-col gap-1">
              <span class="text-sm text-fg-soft">Observação (opcional)</span>
              <input type="text" maxlength="500" data-inventory-note
                class="w-full rounded-xl border border-edge-field bg-surface px-3.5 py-2.5 text-base text-fg"
                [value]="line.note" [disabled]="disabled()"
                [placeholder]="line.status === 'DAMAGED' ? 'O que aconteceu?' : ''"
                (change)="onNoteInput(item, $event)" />
            </label>
          </div>

          @if (photos()) {
            <div class="flex flex-col gap-2" data-inventory-photos>
              <p class="m-0 text-sm text-fg-soft">
                <span class="tabular-nums">Fotos {{ item.photos.length }}/{{ maxPhotos }}</span>
                <span class="text-fg-subtle"> · As fotos salvam na hora, mesmo se você cancelar.</span>
              </p>
              <!-- gap-4: o alvo de 44px do «×» passa 16px da foto e não pode invadir a vizinha. -->
              <div class="flex flex-wrap items-center gap-4">
                @for (p of item.photos; track p.id) {
                  <span class="relative size-16 shrink-0 fade-in">
                    @if (p.url) {
                      <img [src]="p.url" [alt]="'Foto de ' + item.name" width="64" height="64" loading="lazy"
                        class="size-16 rounded-xl object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" />
                    } @else {
                      <span class="flex size-16 items-center justify-center rounded-xl bg-placeholder-fill px-1 text-center text-xs text-fg-subtle"
                        data-inventory-photo-missing>Sem prévia</span>
                    }
                    <button type="button" data-inventory-photo-remove
                      class="absolute -right-2 -top-2 inline-flex size-7 items-center justify-center rounded-full bg-fg-strong text-surface text-sm font-semibold
                             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                             after:absolute after:-inset-2 after:content-['']"
                      [disabled]="photoBusy() === item.itemId"
                      [attr.aria-label]="'Remover foto de ' + item.name"
                      (click)="removePhoto(item, p)">×</button>
                  </span>
                }
                @if (item.photos.length < maxPhotos) {
                  <label
                    class="flex size-16 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-edge-strong
                           text-fg-soft press
                           hover:text-fg focus-within:ring-2 focus-within:ring-primary-400"
                    [class.opacity-60]="photoBusy() === item.itemId">
                    <input type="file" [accept]="photoAccept" class="sr-only" data-inventory-photo-input
                      [disabled]="photoBusy() === item.itemId"
                      [attr.aria-label]="'Adicionar foto de ' + item.name"
                      (change)="onPhoto(item, $event)" />
                    <span class="text-xl leading-none" aria-hidden="true">+</span>
                    <span class="text-xs font-medium" aria-live="polite">{{ photoBusy() === item.itemId ? 'Enviando' : 'Foto' }}</span>
                  </label>
                }
              </div>
              @if (undoPhoto() === item.itemId) {
                <div class="flex min-h-11 items-center justify-between gap-3 fade-in" role="status" data-inventory-photo-undo>
                  <span class="text-sm text-fg-soft">Foto removida.</span>
                  <button type="button" data-inventory-photo-undo-btn
                    class="min-h-11 px-3 rounded-xl text-sm font-semibold text-primary-700 dark:text-primary-400 press
                           focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    (click)="photoUndo.emit(item.itemId)">Desfazer</button>
                </div>
              }
              @if (photoErrors()[item.itemId]; as message) {
                <p class="m-0 text-sm text-rose-600 dark:text-rose-300 text-pretty" role="alert" data-inventory-photo-error>{{ message }}</p>
              }
            </div>
          }
        </li>
      }
    </ul>
  `,
})
export class InventoryChecklist {
  readonly items = input.required<readonly VehicleInventoryItem[]>();
  readonly draft = input.required<InventoryDraft>();
  /** Fotos por item (só no inventário do carro; a conferência do aluguel não tem). */
  readonly photos = input(false);
  /** Item com foto subindo agora. */
  readonly photoBusy = input<string | null>(null);
  /** Erro de foto por item: aparece na própria linha, não no topo da folha. */
  readonly photoErrors = input<Readonly<Record<string, string>>>({});
  /** Item com uma remoção de foto ainda desfazível. */
  readonly undoPhoto = input<string | null>(null);
  readonly disabled = input(false);

  readonly draftChange = output<InventoryDraft>();
  readonly photoAdd = output<InventoryPhotoAdd>();
  readonly photoRemove = output<InventoryPhotoRemove>();
  readonly photoUndo = output<string>();

  /** Valor que nenhum chip tem: item ainda sem estado deixa os três apagados. */
  protected readonly noStatus = '' as InventoryStatus;
  protected readonly statusOptions: readonly FilterChipOption<InventoryStatus>[] = INVENTORY_STATUS_OPTIONS;
  protected readonly stepClass = STEP;
  protected readonly maxPhotos = INVENTORY_MAX_PHOTOS;
  protected readonly photoAccept = PHOTO_ACCEPT;

  protected lineOf(item: VehicleInventoryItem): InventoryDraftLine {
    return this.draft()[item.itemId] ?? { status: null, quantity: item.defaultQuantity, note: '' };
  }

  private patch(item: VehicleInventoryItem, line: InventoryDraftLine): void {
    this.draftChange.emit({ ...this.draft(), [item.itemId]: line });
  }

  protected pick(item: VehicleInventoryItem, status: InventoryStatus): void {
    if (this.disabled()) return;
    this.patch(item, withStatus(this.lineOf(item), status, item.defaultQuantity));
  }

  protected setQuantity(item: VehicleInventoryItem, value: number): void {
    const quantity = clampQuantity(value);
    const line = this.lineOf(item);
    // Zero unidades de um item presente é o mesmo que faltando.
    this.patch(item, quantity === 0 ? { ...line, status: 'MISSING', quantity } : { ...line, quantity });
  }

  protected onQuantityInput(item: VehicleInventoryItem, event: Event): void {
    this.setQuantity(item, Number((event.target as HTMLInputElement).value));
  }

  protected onNoteInput(item: VehicleInventoryItem, event: Event): void {
    this.patch(item, { ...this.lineOf(item), note: (event.target as HTMLInputElement).value });
  }

  protected onPhoto(item: VehicleInventoryItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.photoAdd.emit({ itemId: item.itemId, file });
  }

  protected removePhoto(item: VehicleInventoryItem, photo: InventoryPhoto): void {
    this.photoRemove.emit({ itemId: item.itemId, photoId: photo.id });
  }
}
