import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { InventoryPhoto, InventoryStatus, VehicleInventoryItem } from '../../types/inventory.types';
import { INVENTORY_CHIP_CLASS, inventoryDay } from '../../utils/inventory-board';
import {
  INVENTORY_STATUS_LABEL,
  InventoryDraftLine,
  clampQuantity,
  withStatus,
} from '../../utils/inventory-view';
import { PHOTO_ACCEPT } from '../documents/document-file-rules';
import { InventoryIcon } from './inventory-icon';
import { INVENTORY_MAX_PHOTOS } from './inventory-photo-rules';

interface Choice {
  readonly value: InventoryStatus;
  readonly label: string;
  readonly path: string;
}

const CHOICES: readonly Choice[] = [
  { value: 'PRESENT', label: INVENTORY_STATUS_LABEL.PRESENT, path: 'M5 12l5 5l10 -10' },
  { value: 'MISSING', label: INVENTORY_STATUS_LABEL.MISSING, path: 'M18 6l-12 12M6 6l12 12' },
  {
    value: 'DAMAGED',
    label: INVENTORY_STATUS_LABEL.DAMAGED,
    path: 'M12 9v4M12 17v.01M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z',
  },
];

/** Botão redondo de 44px sobre o cartão: a página (#000) é o segundo tom, sem contorno. */
const ROUND =
  'press inline-grid size-11 shrink-0 place-items-center rounded-full bg-canvas text-fg ' +
  'disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

/**
 * Um passo da conferência (canvas InvConferir): ícone grande, o nome, as três escolhas grandes,
 * a quantidade (opcional), as fotos (só no carro) e a observação. Não grava nada: devolve a
 * linha nova em `lineChange`; as fotos saem na hora pelo pai.
 */
@Component({
  selector: 'app-inventory-step-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InventoryIcon],
  host: { class: 'flex flex-col gap-6', '[attr.data-item]': 'item().itemId' },
  styles: `
    .choice { transition: background-color 180ms ease, color 180ms ease, transform 120ms cubic-bezier(0.2, 0.9, 0.3, 1); }
    .choice[aria-checked='true'] svg { animation: is-pop 320ms cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes is-pop { 0% { transform: scale(0.6); } 60% { transform: scale(1.18); } 100% { transform: scale(1); } }
    @media (prefers-reduced-motion: reduce) {
      .choice { transition: none; }
      .choice[aria-checked='true'] svg { animation: none; }
    }
  `,
  template: `
    <div class="flex flex-col items-center gap-2 text-center">
      <span class="mb-2 inline-grid size-20 place-items-center rounded-full bg-canvas text-fg">
        <app-inventory-icon [code]="item().code" [name]="item().name" [size]="40" [stroke]="1.6" />
      </span>
      <h2 [id]="headingId()" class="m-0 font-display text-[26px] font-bold leading-[1.1] tracking-[-0.02em] text-fg [text-wrap:balance]">
        {{ item().name }}
      </h2>
      <p class="m-0 text-[13px] text-fg-subtle">{{ lastLine() }}</p>
    </div>

    <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Como está" (keydown)="onKeydown($event)">
      @for (c of choices; track c.value; let i = $index) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="line().status === c.value"
          [attr.tabindex]="i === rovingIndex() ? 0 : -1"
          [attr.data-choice]="c.value"
          [disabled]="disabled()"
          class="choice press flex h-[88px] flex-col items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60"
          [class]="line().status === c.value ? chipClass[c.value] : 'bg-canvas text-fg'"
          (click)="pick(c.value)"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="c.path" /></svg>
          {{ c.label }}
        </button>
      }
    </div>

    <div class="flex flex-col gap-4">
      @if (line().status === 'PRESENT' || line().status === 'DAMAGED') {
        <div class="flex min-h-11 items-center justify-between gap-3 fade-in" data-inventory-qty-row>
          <span class="text-base text-fg" [id]="qtyId()">Quantidade<small class="block text-xs text-fg-subtle">Padrão: {{ item().defaultQuantity }}</small></span>
          <div class="flex items-center gap-1" role="group" [attr.aria-labelledby]="qtyId()">
            <button type="button" [class]="round" [disabled]="disabled() || line().quantity <= 0"
              [attr.aria-label]="'Menos um: ' + item().name" data-inventory-qty-minus (click)="setQuantity(line().quantity - 1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
            </button>
            <b class="min-w-8 text-center font-display text-[17px] tabular-nums text-fg" aria-live="polite" data-inventory-qty>{{ line().quantity }}</b>
            <button type="button" [class]="round" [disabled]="disabled() || line().quantity >= 99"
              [attr.aria-label]="'Mais um: ' + item().name" data-inventory-qty-plus (click)="setQuantity(line().quantity + 1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>
        </div>
      }

      @if (photos()) {
        <div class="flex flex-col gap-3" data-inventory-photos>
          <div class="flex min-h-11 items-center justify-between gap-3">
            @if (item().photos.length < maxPhotos) {
              <label class="press inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-canvas px-4 text-[15px] font-medium text-fg
                            focus-within:ring-2 focus-within:ring-primary-400"
                [class.opacity-60]="busy()">
                <input type="file" [accept]="photoAccept" class="sr-only" data-inventory-photo-input
                  [disabled]="busy() || disabled()" [attr.aria-label]="'Adicionar foto de ' + item().name" (change)="onPhoto($event)" />
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
                </svg>
                <span aria-live="polite">{{ busy() ? 'Enviando…' : 'Adicionar foto' }}</span>
              </label>
            } @else {
              <span class="text-sm text-fg-subtle">Limite de fotos atingido</span>
            }
            <span class="text-[13px] text-fg-subtle tabular-nums" data-inventory-photo-count>{{ item().photos.length }} de {{ maxPhotos }}</span>
          </div>
          @if (item().photos.length > 0) {
            <!-- gap-4: o alvo de 44px do «×» passa 16px da foto e não pode invadir a vizinha. -->
            <div class="flex flex-wrap items-center gap-4">
              @for (p of item().photos; track p.id) {
                <span class="relative size-16 shrink-0 fade-in">
                  @if (p.url) {
                    <img [src]="p.url" [alt]="'Foto de ' + item().name" width="64" height="64" loading="lazy"
                      class="size-16 rounded-xl object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" />
                  } @else {
                    <span class="flex size-16 items-center justify-center rounded-xl bg-placeholder-fill px-1 text-center text-xs text-fg-subtle"
                      data-inventory-photo-missing>Sem prévia</span>
                  }
                  <button type="button" data-inventory-photo-remove
                    class="absolute -right-2 -top-2 inline-flex size-7 items-center justify-center rounded-full bg-fg-strong text-sm font-semibold text-surface
                           after:absolute after:-inset-2 after:content-[''] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    [disabled]="busy()" [attr.aria-label]="'Remover foto de ' + item().name" (click)="photoRemove.emit(p.id)">×</button>
                </span>
              }
            </div>
          }
          <p class="m-0 text-xs text-fg-subtle">As fotos salvam na hora, mesmo se você fechar sem concluir.</p>
          @if (undo()) {
            <div class="flex min-h-11 items-center justify-between gap-3 fade-in" role="status" data-inventory-photo-undo>
              <span class="text-sm text-fg-soft">Foto removida.</span>
              <button type="button" data-inventory-photo-undo-btn
                class="press min-h-11 rounded-xl px-3 text-sm font-semibold text-primary-700 dark:text-primary-400
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                (click)="photoUndo.emit()">Desfazer</button>
            </div>
          }
          @if (photoError(); as message) {
            <p class="m-0 text-sm text-rose-600 dark:text-rose-300 [text-wrap:pretty]" role="alert" data-inventory-photo-error>{{ message }}</p>
          }
        </div>
      }

      <div class="flex flex-col gap-2">
        <label class="text-[13px] font-medium text-fg-soft" [attr.for]="noteId()">Observação (opcional)</label>
        <textarea
          [id]="noteId()"
          rows="2"
          maxlength="500"
          data-inventory-note
          class="min-h-[72px] w-full resize-none rounded-xl border border-edge-field bg-surface px-4 py-3 text-base leading-[1.45] text-fg
                 placeholder:text-fg-faint focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-400/40"
          [value]="line().note"
          [disabled]="disabled()"
          [placeholder]="line().status === 'DAMAGED' ? 'O que aconteceu?' : 'Ex.: guardado no porta-malas, ao lado do estepe'"
          (input)="onNote($event)"
        ></textarea>
      </div>
    </div>
  `,
})
export class InventoryStepItem {
  readonly item = input.required<VehicleInventoryItem>();
  readonly line = input.required<InventoryDraftLine>();
  readonly photos = input(false);
  readonly busy = input(false);
  readonly photoError = input<string | null>(null);
  readonly undo = input(false);
  readonly disabled = input(false);

  readonly lineChange = output<InventoryDraftLine>();
  readonly photoAdd = output<File>();
  readonly photoRemove = output<InventoryPhoto['id']>();
  readonly photoUndo = output<void>();

  protected readonly choices = CHOICES;
  protected readonly chipClass = INVENTORY_CHIP_CLASS;
  protected readonly round = ROUND;
  protected readonly maxPhotos = INVENTORY_MAX_PHOTOS;
  protected readonly photoAccept = PHOTO_ACCEPT;

  protected readonly headingId = computed(() => `inv-step-${this.item().itemId}`);
  protected readonly qtyId = computed(() => `inv-step-qty-${this.item().itemId}`);
  protected readonly noteId = computed(() => `inv-step-note-${this.item().itemId}`);
  /** Sem escolha, o primeiro entra no Tab; com escolha, a marcada (radiogroup do APG). */
  protected readonly rovingIndex = computed(() =>
    Math.max(0, CHOICES.findIndex((c) => c.value === this.line().status)),
  );
  protected readonly lastLine = computed(() => {
    const i = this.item();
    if (!i.status) return 'Ainda não conferido neste carro';
    const day = inventoryDay(i.updatedAt);
    return `Na última conferência: ${INVENTORY_STATUS_LABEL[i.status]}${day ? `, em ${day}` : ''}`;
  });

  protected pick(status: InventoryStatus): void {
    if (this.disabled()) return;
    this.lineChange.emit(withStatus(this.line(), status, this.item().defaultQuantity));
  }

  /** Setas andam entre as três escolhas e já escolhem (radiogroup do APG). */
  protected onKeydown(event: KeyboardEvent): void {
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = (this.rovingIndex() + delta + CHOICES.length) % CHOICES.length;
    this.pick(CHOICES[next].value);
    const group = event.currentTarget as HTMLElement;
    group.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus();
  }

  protected setQuantity(value: number): void {
    const quantity = clampQuantity(value);
    const line = this.line();
    // Zero unidades de um item presente é o mesmo que faltando.
    this.lineChange.emit(quantity === 0 ? { ...line, status: 'MISSING', quantity } : { ...line, quantity });
  }

  protected onNote(event: Event): void {
    this.lineChange.emit({ ...this.line(), note: (event.target as HTMLTextAreaElement).value });
  }

  protected onPhoto(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) this.photoAdd.emit(file);
  }
}
