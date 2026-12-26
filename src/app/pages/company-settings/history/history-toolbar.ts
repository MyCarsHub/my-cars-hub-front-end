import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import {
  type DateRange,
  DateRangePicker,
} from '../../../components/date-range-picker/date-range-picker';
import { ListSearchField } from '../../../components/lists/list-toolbar/list-search-field';
import { ListPeriod } from '../../../components/lists/list-toolbar/list-toolbar';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { HISTORY_PRESETS, isGoodRange, presetOf, rangeWords } from './history-filters';

export interface PersonOption {
  readonly value: string;
  readonly label: string;
}

const SEARCH_WAIT_MS = 300;

/**
 * The top row of the history: period, person and search. The two pills are always in sight, as in
 * the approved drawing, so this row takes the place of the "Filtros" button of the other lists. On
 * the phone the search is a circle that takes the row while it is in use.
 */
@Component({
  selector: 'app-history-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, DateRangePicker, Icon, ListPeriod, ListSearchField],
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex items-center gap-2">
      <div [class]="pill + ' md:basis-47 ' + room()">
        <button
          type="button"
          listPeriod
          data-history-period
          aria-haspopup="dialog"
          [attr.aria-label]="'Período: ' + rangeText()"
          (click)="openPeriod()"
        >
          <span class="block truncate max-sm:-mr-2 max-sm:-ml-1 max-sm:text-sm">{{
            rangeText()
          }}</span>
        </button>
        <app-icon name="chevron-down" [size]="16" [class]="arrow" />
      </div>
      <div [class]="pill + ' md:basis-52 ' + room()">
        <!-- The select covers the pill: its text stays at 16px (iOS zooms below it), what is read fits. -->
        <select
          #who
          data-history-person
          aria-label="Pessoa"
          class="peer absolute inset-0 z-10 size-full cursor-pointer appearance-none text-base opacity-0"
          (change)="personChange.emit(who.value)"
        >
          <option value="" [selected]="!person()">{{ everyone }}</option>
          @for (option of people(); track option.value) {
            <option [value]="option.value" [selected]="option.value === person()">
              {{ option.label }}
            </option>
          }
        </select>
        <span
          aria-hidden="true"
          data-history-person-text
          class="flex min-h-12 items-center rounded-full bg-surface pr-8 pl-4 text-sm font-semibold
                 text-fg peer-focus-visible:ring-2 peer-focus-visible:ring-primary-400
                 peer-focus-visible:ring-inset sm:pr-10 sm:pl-5 sm:text-base"
        >
          <span class="truncate">{{ personText() }}</span>
        </span>
        <app-icon name="chevron-down" [size]="16" [class]="arrow" />
      </div>
      <app-list-search-field
        fieldId="history-search"
        label="Buscar por motorista, placa ou valor"
        placeholder="Motorista, placa ou valor"
        [value]="draft()"
        [shares]="true"
        (typed)="onType($event)"
      />
    </div>

    @if (picking()) {
      <app-bottom-sheet #sheet title="Período" (closed)="picking.set(false)">
        <app-date-range-picker
          [initialPreset]="preset()"
          [presetKeys]="presets"
          [presetListOrder]="true"
          [wrapChips]="true"
          periodEnd="today"
          [allowFuture]="false"
          [resolvedRange]="range()"
          (rangeChange)="range.set($event)"
        />
        @if (!good()) {
          <p role="alert" class="mt-3 px-1 text-sm text-danger-note">Escolha até 1 ano por vez.</p>
        }
        <div sheetFooter class="pt-3">
          <button
            type="button"
            appButton
            full
            data-history-period-apply
            [disabled]="!good()"
            (click)="apply(sheet)"
          >
            Ver atividade
          </button>
        </div>
      </app-bottom-sheet>
    }
  `,
})
export class HistoryToolbar {
  readonly value = input.required<DateRange>();
  readonly people = input.required<readonly PersonOption[]>();
  readonly person = input('');

  readonly rangeChange = output<DateRange>();
  readonly personChange = output<string>();
  readonly queryChange = output<string>();

  protected readonly presets = HISTORY_PRESETS;
  protected readonly pill =
    'relative min-w-0 basis-0 overflow-hidden rounded-full md:grow-0 md:visible ' +
    'transition-[flex-grow] duration-enter ease-ios motion-reduce:transition-none';
  protected readonly arrow =
    'pointer-events-none absolute inset-y-0 right-3 sm:right-4 items-center text-fg-muted';

  protected readonly rangeText = computed(() => rangeWords(this.value()));
  protected readonly picking = signal(false);
  /** The period being chosen: it only counts on "Ver atividade". */
  protected readonly range = linkedSignal(() => this.value());
  protected readonly everyone = 'Pessoa: todas';
  protected readonly personText = computed(
    () => this.people().find((p) => p.value === this.person())?.label ?? this.everyone,
  );
  protected readonly preset = computed(() => presetOf(this.value()));
  protected readonly good = computed(() => isGoodRange(this.range(), todayInBusinessTz()));

  /** What is in the box, exactly as typed. The search the page makes of it never comes back here. */
  protected readonly draft = signal('');
  private readonly field = viewChild(ListSearchField);
  /** On the phone the open search needs the whole row. */
  protected readonly room = computed(() => (this.field()?.open() ? 'grow-0 invisible' : 'grow'));

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  /** "Limpar filtros" of the page: empties the box and drops a search still waiting to go. */
  clearSearch(): void {
    this.cancel();
    this.draft.set('');
  }

  protected openPeriod(): void {
    this.range.set(this.value());
    this.picking.set(true);
  }

  protected apply(sheet: BottomSheet): void {
    if (!this.good()) return;
    this.rangeChange.emit(this.range());
    sheet.requestClose(true);
  }

  protected onType(text: string): void {
    this.draft.set(text);
    this.cancel();
    this.timer = setTimeout(() => this.queryChange.emit(text), SEARCH_WAIT_MS);
  }

  private cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
