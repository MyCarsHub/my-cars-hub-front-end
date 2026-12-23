import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { Icon } from '../../components/core/icon/icon';
import { IconRow } from '../../components/core/icon-row/icon-row';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { BrlPipe } from '../../pipes/brl.pipe';
import type { RentalInvoiceItem } from '../../types/rental-invoice.types';
import { itemKey, separateKind, separateLine } from '../../utils/rental-invoices-view';
import type { NoteStep } from './invoice-note';

/** Caução, multas e atraso: cada valor sozinho, sem soma, porque quem decide é o contador. */
@Component({
  selector: 'app-invoice-separate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, BrlPipe, DataListMenuItem, Icon, IconRow, RouterLink],
  host: { class: 'block rounded-3xl bg-surface p-4 lg:p-5' },
  template: `
    <h2 class="text-base font-semibold text-fg">Separadas: confirme com seu contador</h2>
    <p class="mt-1 text-sm text-fg-muted text-pretty">
      Caução, atraso e multa de trânsito não entram no valor a emitir.
    </p>
    <ul class="mt-2.5 grid gap-x-6 gap-y-1" [class.lg:grid-cols-3]="!narrow()">
      @for (item of items(); track key(item)) {
        @let kind = kindOf(item);
        <li>
          <app-icon-row [icon]="kind.icon" [title]="kind.label" [detail]="line(item)">
            <span class="shrink-0 text-base font-semibold text-fg tabular-nums whitespace-nowrap">{{
              item.amountCents | brl
            }}</span>
            @if (canManage()) {
              <app-actions-menu
                class="-mr-2.5"
                [label]="'Ações de ' + kind.label + ', ' + line(item)"
                [heading]="kind.label"
                [subtitle]="line(item)"
              >
                @if (item.mark) {
                  <button type="button" dataListMenuItem (click)="pick(item, 'note')">
                    <app-icon name="receipt" [size]="24" /> Ver a marca
                  </button>
                } @else {
                  <button type="button" dataListMenuItem (click)="pick(item, 'mark')">
                    <app-icon name="check" [size]="24" /> Marcar como emitida
                  </button>
                  <button type="button" dataListMenuItem (click)="pick(item, 'skip')">
                    <app-icon name="ban" [size]="24" /> Não precisa de nota
                  </button>
                }
                @if (item.status === 'ISSUED') {
                  <button type="button" dataListMenuItem (click)="pick(item, 'mark')">
                    <app-icon name="edit" [size]="24" /> Corrigir número ou data
                  </button>
                }
                @if (item.rentalId) {
                  <a dataListMenuItem [routerLink]="['/alugueis', item.rentalId]">
                    <app-icon name="key" [size]="24" /> Ver aluguel
                  </a>
                }
                @if (item.mark) {
                  <button type="button" dataListMenuItem="danger" (click)="undo.emit(item)">
                    <app-icon name="undo" [size]="24" /> Desfazer
                  </button>
                }
              </app-actions-menu>
            } @else {
              <button
                type="button"
                class="press -mr-2.5 grid size-11 shrink-0 place-items-center rounded-full text-fg-subtle
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [attr.aria-label]="'Abrir ' + kind.label + ', ' + line(item)"
                (click)="pick(item, 'note')"
              >
                <app-icon name="chevron-right" [size]="20" />
              </button>
            }
          </app-icon-row>
        </li>
      }
    </ul>
  `,
})
export class InvoiceSeparate {
  readonly items = input.required<readonly RentalInvoiceItem[]>();
  readonly canManage = input(false);
  /** Com a nota aberta ao lado sobra uma coluna só. */
  readonly narrow = input(false);
  readonly opened = output<{ item: RentalInvoiceItem; step: NoteStep }>();
  readonly undo = output<RentalInvoiceItem>();

  protected readonly key = itemKey;
  protected readonly kindOf = separateKind;
  protected readonly line = separateLine;

  protected pick(item: RentalInvoiceItem, step: NoteStep): void {
    this.opened.emit({ item, step });
  }
}
