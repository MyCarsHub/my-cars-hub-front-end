import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
  DataListLeading,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { formatPlate } from '../../../utils/display-format';
import { PlatePipe } from '../../../pipes/plate.pipe';
import type { DriverRentalCard } from './driver-rentals-list';

/**
 * The rows of "Meus aluguéis" in the new look, on the shared list. Not `app-rental-records`: that one
 * is the rental company's (driver, billing, deposit, total) and its rows have no charge to warn about.
 */
@Component({
  selector: 'app-driver-rental-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    PlatePipe,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  host: { class: 'block' },
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="cards()"
      [rowId]="rowId"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      noMatchText="Nenhum aluguel encontrado com estes filtros."
      emptyText="Você ainda não tem aluguéis. Quando a locadora criar o seu, ele aparece aqui."
      ariaLabel="Meus aluguéis"
      pictureShape="wide"
      cardsBelow="lg"
      [fit]="true"
      [rowTarget]="true"
      [actionsLabel]="actionsLabel"
      [menuHeader]="menuHeader"
      [page]="page()"
      [totalPages]="totalPages()"
      [total]="total()"
      [itemNoun]="noun"
      (rowActivate)="open($event)"
      (pageChange)="pageChange.emit($event)"
      (retry)="retry.emit()"
      (clearFilters)="clearFilters.emit()"
    >
      <ng-template dataListLeading let-row>
        <app-vehicle-thumb [vehicle]="{ model: asCard(row).carModel }" />
      </ng-template>
      <ng-template dataListCell="vehicle" let-row>
        @let c = asCard(row);
        <a
          [routerLink]="['/alugueis', c.id]"
          [attr.aria-label]="'Abrir aluguel do veículo ' + c.plate"
          class="block rounded-lg font-semibold text-fg tabular-nums focus-visible:outline-2 focus-visible:outline-primary-500"
          data-open
          >{{ c.plate | plate }}</a
        >
        <span class="mt-1 block text-sm font-normal text-fg-muted">{{ c.model }}</span>
      </ng-template>
      <ng-template dataListCell="next" let-row let-card="card">
        @if (asCard(row).alert; as alert) {
          <span
            [class]="
              alert.tone === 'danger' ? 'font-semibold text-rose-700 dark:text-rose-300' : ''
            "
            data-alert
            >{{ card ? alert.text : inColumn(alert.text) }}</span
          >
        }
      </ng-template>
      <ng-template dataListCell="rate" let-row let-card="card">
        @if (asCard(row).rate; as rate) {
          <span class="whitespace-nowrap" data-rate>{{
            card ? rate.replace(' por ', '/') : rate
          }}</span>
        }
      </ng-template>
      <ng-template dataListCell="status" let-row>
        <app-status-chip size="sm" [colorClass]="asCard(row).chipClass">{{
          asCard(row).chipLabel
        }}</app-status-chip>
      </ng-template>
      <ng-template dataListActions let-row>
        <a dataListMenuItem [routerLink]="['/alugueis', asCard(row).id]">Ver detalhes</a>
        <a dataListMenuItem routerLink="/vistorias">Vistorias</a>
      </ng-template>
    </app-data-list>
  `,
})
export class DriverRentalRecords {
  readonly cards = input.required<readonly DriverRentalCard[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);

  protected readonly noun = ['aluguel', 'aluguéis'] as const;
  protected readonly columns: readonly DataListColumn<DriverRentalCard>[] = [
    { key: 'vehicle', header: 'Carro', value: (c) => c.plate, primary: true },
    { key: 'period', header: 'Período', value: (c) => c.periodText, card: 'line' },
    { key: 'next', header: 'Próxima cobrança', value: (c) => c.alert?.text ?? null, card: 'below' },
    { key: 'rate', header: 'Valor', value: (c) => c.rate || null, end: true, card: 'end' },
    { key: 'status', header: 'Situação', kind: 'status', value: (c) => c.chipLabel, card: 'line' },
  ];
  protected readonly rowId = (c: DriverRentalCard): string => c.id;
  protected readonly actionsLabel = (c: DriverRentalCard): string =>
    `Ações do aluguel de ${c.plate}`;
  protected readonly menuHeader = (c: DriverRentalCard): DataListMenuHeader => ({
    heading: formatPlate(c.plate),
    subtitle: c.model,
  });
  /** The list's templates do not know the type of the row. */
  protected readonly asCard = (row: unknown): DriverRentalCard => row as DriverRentalCard;

  /** Under the header "Próxima cobrança" the words are not said twice. */
  protected inColumn(text: string): string {
    return text.replace(/^Próxima cobrança em /, 'Em ');
  }

  protected open(card: DriverRentalCard): void {
    void this.router.navigate(['/alugueis', card.id]);
  }
}
