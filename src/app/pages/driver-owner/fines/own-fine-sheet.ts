import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { BrlPipe } from '../../../pipes/brl.pipe';
import type { DriverFine } from '../../../types/driver-fine.types';
import { canPay, fineFacts, isLate, withDiscount } from './own-fines.model';

/** One fine, read whole: what a lookup brought cannot be edited, only paid. */
@Component({
  selector: 'app-own-fine-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, BrlPipe, Button, KvList, RouterLink],
  template: `
    <app-bottom-sheet [title]="fine().description" (closed)="closed.emit()">
      <div class="grid gap-4" data-fine-sheet>
        <p class="m-0 text-4xl tracking-tight tabular-nums">{{ fine().amountCents | brl }}</p>
        @if (discounted(); as cents) {
          <p class="m-0 -mt-2 text-base text-fg-muted tabular-nums">Até o vencimento, {{ cents | brl }} com 20% de desconto.</p>
        }
        <dl appKvList flush dense>
          @for (fact of facts(); track fact.label) {
            <div><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
          }
        </dl>
      </div>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        @if (fine().editable) {
          <a appButton="neutral" full class="order-last md:order-none" [routerLink]="['/minhas-multas', fine().id, 'editar']">Editar</a>
        }
        @if (payable()) {
          <button type="button" appButton full data-sheet-pay (click)="pay.emit()">Marcar como paga</button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class OwnFineSheet {
  readonly fine = input.required<DriverFine>();
  readonly today = input.required<string>();
  readonly pay = output<void>();
  readonly closed = output<void>();

  protected readonly facts = computed(() => fineFacts(this.fine(), this.today()));
  protected readonly payable = computed(() => canPay(this.fine()));
  protected readonly discounted = computed(() => {
    const fine = this.fine();
    if (fine.status !== 'PENDING' || !fine.dueDate || isLate(fine, this.today())) return null;
    return withDiscount(fine.amountCents);
  });
}
