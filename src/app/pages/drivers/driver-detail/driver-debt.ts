import { ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { DriverDebtDto, DriverDebtLine } from '../../../types/charge-resolution.types';
import type { ChargeKind, RentalListItemDto } from '../../../types/rental.types';
import { formatModel, formatPersonName, formatPlate } from '../../../utils/display-format';
import { shortChargeName } from '../../rentals/charges-flex/charges-flex';

const count = (n: number, one: string, many: string): string => (n ? `${n} ${n === 1 ? one : many}` : '');

/** "1 perda e 1 atrasada". */
export function debtDetail(debt: DriverDebtDto): string {
  return [count(debt.lossCount, 'perda', 'perdas'), count(debt.overdueCount, 'atrasada', 'atrasadas')]
    .filter(Boolean)
    .join(' e ');
}

/** "Deve R$ 1.000,00 do último aluguel.", or without the rental when the debt is not only of it. */
export function debtSentence(
  debt: DriverDebtDto | null,
  rentals: readonly RentalListItemDto[],
): string {
  if (!debt || debt.totalCents <= 0) return '';
  const last = [...rentals].sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const charges = debt.charges ?? [];
  const only = !!last && charges.length > 0 && charges.every((c) => c.rentalId === last.id);
  return `Deve ${formatBrl(debt.totalCents)}${only ? ' do último aluguel' : ''}.`;
}

/** The charges behind "Dívida em aberto": each one opens its rental. */
@Component({
  selector: 'app-driver-debt-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, ListChevron, ListRow, RouterLink, StatusChip],
  template: `
    <app-bottom-sheet title="Dívida em aberto" [subtitle]="name()" (closed)="closed.emit()">
      <div class="-mx-card">
        @for (line of lines(); track line.id) {
          <a appListRow [routerLink]="['/alugueis', line.rentalId]" data-debt-line>
            <span class="t"><b>{{ line.title }}</b><small>{{ line.car }}</small></span>
            <span class="v flex flex-col items-end gap-1 text-fg!"
              >{{ line.amount }}
              <app-status-chip size="sm" [tone]="line.loss ? 'neutral' : 'red'">{{ line.loss ? 'Perda' : 'Atrasada' }}</app-status-chip>
            </span>
            <app-list-chevron />
          </a>
        }
      </div>
      <div sheetFooter>
        <button type="button" appButton="neutral" full (click)="sheet().requestClose()">Fechar</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class DriverDebtSheet {
  readonly debt = input.required<DriverDebtDto>();
  readonly driverName = input('');
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly name = computed(() => formatPersonName(this.driverName()) || null);
  protected readonly lines = computed(() =>
    (this.debt().charges ?? []).map((c) => ({
      id: c.chargeId,
      rentalId: c.rentalId,
      title: shortChargeName({ kind: c.kind as ChargeKind, periodIndex: c.periodIndex }, c.billingFrequency) ?? 'Cobrança',
      car: carOf(c),
      amount: formatBrl(c.amountCents),
      loss: c.status === 'LOSS',
    })),
  );
}

function carOf(line: DriverDebtLine): string {
  const plate = line.plate ? formatPlate(line.plate) : '';
  return [formatModel(line.model), plate].filter(Boolean).join(', ');
}
