import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Initials } from '../../../components/core/initials/initials';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListCell,
  type DataListColumn,
  DataListLeading,
} from '../../../components/lists/data-list/data-list';
import type { DataListWords } from '../../../components/lists/data-list/data-list-state';
import { HistoryChangeText, HistoryDisc } from './history-parts';
import type { HistoryRowView } from './history-view';

/**
 * The acts of the company, by day, with the states and the pages of the list. It decides nothing.
 * In a phone row the picture is what was done; in the table it is who did it, as in the drawing.
 */
@Component({
  selector: 'app-history-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataList,
    DataListCell,
    DataListLeading,
    HistoryChangeText,
    HistoryDisc,
    Initials,
    StatusChip,
  ],
  host: { class: 'block' },
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="rows()"
      [rowId]="rowId"
      [groupOf]="dayOf"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      noMatchText="Nenhuma ação com esses filtros."
      [emptyText]="emptyText()"
      ariaLabel="Atividade da empresa"
      cardsBelow="lg"
      [fit]="true"
      [rowTarget]="true"
      [animateRows]="true"
      [page]="page()"
      [totalPages]="totalPages()"
      [total]="total()"
      [itemNoun]="noun"
      (rowActivate)="opened.emit($event)"
      (pageChange)="pageChange.emit($event)"
      (retry)="retry.emit()"
      (clearFilters)="clearFilters.emit()"
    >
      <ng-template dataListLeading let-row let-card="card">
        @let r = asRow(row);
        @if (card) {
          <app-history-disc [icon]="r.icon" [money]="r.money" />
        } @else {
          <app-initials [name]="r.name" />
        }
      </ng-template>

      <ng-template dataListCell="who" let-row let-card="card">
        @let r = asRow(row);
        <button
          type="button"
          data-history-open
          aria-haspopup="dialog"
          [attr.aria-label]="card ? null : r.title"
          class="block cursor-pointer rounded-lg text-left wrap-anywhere focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          [class]="card ? 'font-medium' : 'text-base text-fg'"
          (click)="opened.emit(r)"
        >
          {{ card ? r.title : r.name }}
        </button>
        @if (!card && r.access) {
          <p class="text-fg-muted">{{ r.access }}</p>
        }
      </ng-template>

      <ng-template dataListCell="what" let-row let-card="card">
        @let r = asRow(row);
        @if (card) {
          {{ r.label }}
        } @else {
          <div class="flex items-center gap-2.5">
            <app-history-disc [icon]="r.icon" [money]="r.money" />
            <div class="min-w-0">
              <p class="text-base text-fg">{{ r.entry.action }}</p>
              @if (r.label) {
                <p class="text-fg-muted wrap-anywhere">{{ r.label }}</p>
              }
            </div>
          </div>
        }
      </ng-template>

      <ng-template dataListCell="change" let-row>
        @if (asRow(row).change; as change) {
          <app-history-change [change]="change" />
        }
      </ng-template>

      <ng-template dataListCell="type" let-row let-card="card">
        @let r = asRow(row);
        <app-status-chip size="sm" [tone]="r.chip.tone">{{ r.chip.label }}</app-status-chip>
        @if (card) {
          <span class="ml-2 tabular-nums">{{ r.line }}</span>
        }
      </ng-template>
    </app-data-list>
  `,
})
export class HistoryRecords {
  readonly rows = input.required<readonly HistoryRowView[]>();
  readonly emptyText = input.required<DataListWords>();
  readonly loading = input(false);
  readonly error = input<DataListWords | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly opened = output<HistoryRowView>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  protected readonly noun = ['ação', 'ações'] as const;
  protected readonly columns: readonly DataListColumn<HistoryRowView>[] = [
    { key: 'who', header: 'Quem fez', value: (r) => r.name, primary: true },
    { key: 'what', header: 'O que fez', value: (r) => r.label, card: 'below', blank: true },
    {
      key: 'change',
      header: 'O que mudou',
      value: (r) => r.change?.words,
      card: 'below',
      blank: true,
    },
    {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.entry.amountCents,
      end: true,
      nowrap: true,
      card: 'end',
      blank: true,
    },
    { key: 'time', header: 'Hora', value: (r) => r.time, nowrap: true, card: 'none' },
    { key: 'type', header: 'Tipo', kind: 'status', value: (r) => r.chip.label, card: 'line' },
  ];
  protected readonly rowId = (row: HistoryRowView): string => row.key;
  protected readonly dayOf = (row: HistoryRowView): string => row.day;
  protected readonly asRow = (row: unknown): HistoryRowView => row as HistoryRowView;
}
