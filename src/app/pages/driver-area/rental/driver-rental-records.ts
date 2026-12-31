import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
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
import type { RentalBillingFrequency } from '../../../types/rental.types';
import { formatPlate } from '../../../utils/display-format';
import { PlatePipe } from '../../../pipes/plate.pipe';
import { plural } from './driver-rental-view';
import type { DriverRentalCard } from './driver-rentals-list';

const RATE_HEADER = { DAILY: 'Dia', WEEKLY: 'Semana', MONTHLY: 'Mês', EACH: 'Valor' } as const;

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
      [columns]="columns()"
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
          class="relative block rounded-lg font-semibold before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 text-fg tabular-nums focus-visible:outline-2 focus-visible:outline-primary-500"
          data-open
          >{{ c.plate | plate }}</a
        >
        <span class="mt-1 block text-sm font-normal text-fg-muted">{{ c.model }}</span>
      </ng-template>
      <ng-template dataListCell="next" let-row let-card="card">
        @if (asCard(row).alert; as alert) {
          <span data-alert>{{ card ? alert.text : inColumn(alert.text) }}</span>
        } @else if (asCard(row).settled) {
          <span data-settled>Tudo quitado</span>
        }
      </ng-template>
      <ng-template dataListCell="rate" let-row let-card="card">
        @if (asCard(row).rate; as rate) {
          <span class="whitespace-nowrap" data-rate>{{
            rateText(rate, card)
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
    @if (countText(); as text) {
      <p class="mt-4 mb-0 px-1 text-sm text-fg-muted tabular-nums" data-list-count>{{ text }}</p>
    }
  `,
})
export class DriverRentalRecords {
  readonly cards = input.required<readonly DriverRentalCard[]>();
  /** Every rental is charged like this, and the page says it: the amounts come without the unit. */
  readonly per = input<RentalBillingFrequency | null>(null);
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
  /** The list counts by itself when it has pages, and the toolbar when it is filtered. */
  protected readonly countText = computed(() => {
    const total = this.total();
    if (!total || this.loading() || this.error() || this.filtered() || this.totalPages() > 1) return '';
    return plural(total, ...this.noun);
  });
  protected readonly columns = computed<readonly DataListColumn<DriverRentalCard>[]>(() => [
    { key: 'vehicle', header: 'Carro', value: (c) => c.plate, primary: true },
    { key: 'period', header: 'Período', value: (c) => c.periodText, card: 'line' },
    { key: 'next', header: 'Próxima cobrança', value: (c) => c.alert?.text ?? (c.settled ? 'Tudo quitado' : null), card: 'below' },
    { key: 'rate', header: RATE_HEADER[this.per() ?? 'EACH'], value: (c) => c.rate || null, end: true, card: 'end' },
    { key: 'status', header: 'Situação', kind: 'status', value: (c) => c.chipLabel, card: 'line' },
  ]);
  protected readonly rowId = (c: DriverRentalCard): string => c.id;
  protected readonly actionsLabel = (c: DriverRentalCard): string =>
    `Ações do aluguel de ${c.plate}`;
  protected readonly menuHeader = (c: DriverRentalCard): DataListMenuHeader => ({
    heading: formatPlate(c.plate),
    subtitle: c.model,
  });
  /** The unit leaves when the page already says it; "por 3 dias" is not a unit and always stays. */
  protected rateText(rate: string, card: boolean): string {
    const [money, unit] = rate.split(' por ');
    if (this.per() && !/^\d/.test(unit)) return money;
    return card ? `${money}/${unit}` : rate;
  }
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
