import { ChangeDetectionStrategy, Component, OnInit, input, output, signal } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { InventoryItem } from '../../../types/inventory.types';

export interface InventoryItemForm {
  name: string;
  defaultQuantity: number;
}

const FIELD =
  'w-full rounded-xl border border-edge-field bg-surface px-3.5 py-3 text-base text-fg ' +
  'focus:outline-none focus:ring-2 focus:ring-primary-600 focus:border-primary-600';

/** Novo item ou edição: nome (até 80) e quantidade que vai com cada carro (1 a 99). */
@Component({
  selector: 'app-inventory-item-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner],
  template: `
    <app-bottom-sheet [title]="item() ? 'Editar item' : 'Novo item'" [busy]="saving()" (closed)="closed.emit()">
      <form id="inventory-item-form" class="flex flex-col gap-5" (submit)="submit($event)" novalidate>
        @if (error() ?? serverError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <label class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-fg-muted">Nome do item</span>
          <input type="text" maxlength="80" autocomplete="off" data-item-name [class]="field"
            placeholder="Ex.: Cabo de carregamento" [value]="name()" (input)="name.set(value($event))" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-fg-muted">Quantidade em cada carro</span>
          <input type="number" inputmode="numeric" min="1" max="99" data-item-qty [class]="field + ' tabular-nums'"
            [value]="quantity()" (input)="quantity.set(value($event))" />
        </label>
      </form>
      <div sheetFooter class="flex flex-col-reverse lg:flex-row gap-3 lg:justify-end">
        <button type="button" (click)="closed.emit()" [disabled]="saving()"
          class="min-h-12 px-5 rounded-xl text-fg-soft font-semibold hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          Cancelar
        </button>
        <button type="submit" form="inventory-item-form" data-item-save [disabled]="saving()"
          class="min-h-12 px-6 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold transition-[scale] active:scale-[0.97]
                 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
          {{ saving() ? 'Salvando…' : 'Salvar' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class InventoryItemSheet implements OnInit {
  readonly item = input<InventoryItem | null>(null);
  readonly saving = input(false);
  readonly serverError = input<string | null>(null);
  readonly save = output<InventoryItemForm>();
  readonly closed = output<void>();

  protected readonly field = FIELD;
  protected readonly name = signal('');
  protected readonly quantity = signal('1');
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const item = this.item();
    if (item) {
      this.name.set(item.name);
      this.quantity.set(String(item.defaultQuantity));
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    const qty = Number(this.quantity());
    if (!name) {
      this.error.set('Dê um nome ao item.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      this.error.set('A quantidade vai de 1 a 99.');
      return;
    }
    this.error.set(null);
    this.save.emit({ name, defaultQuantity: qty });
  }
}
