import { NgTemplateOutlet } from '@angular/common';
import {
  AfterContentChecked,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  computed,
  contentChild,
  contentChildren,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';
import { FilterButton, FilterSheet } from '../../core/filter-sheet/filter-sheet';
import { FilterChipGroup, type FilterChipOption } from '../../filter-chip-group/filter-chip-group';
import { ListSearchField } from './list-search-field';

/** A native select of the iPhone ignores the height given to it: ours has the arrow of our own. */
const OWN_ARROW = 'next:select-arrow ';

/**
 * A select on the toolbar's search line ("Papel: Todos", "Plano: Pro"): 44px, 16px text at every
 * width (no iOS zoom), full width on the phone. Write the prefix in the option text, like
 * Membros does: `<option>Papel: {{ o.label }}</option>`.
 *
 * In the new look it moves into the toolbar's "Filtros" sheet and counts as one filter that is on
 * whenever its choice is not the FIRST option. A select that only orders the list is not a filter:
 * mark it `listFilterSelect="sort"` and it stays out of the count.
 *
 * On a checkbox it adds no look: in the new look the box counts as one filter while it is checked,
 * brings up "Limpar filtros" by itself and is unchecked by it.
 *
 * A date has the look of a select and counts while it holds a day. In the new look the name of a
 * field goes above it: `<label listFilters>` around it (`ListFilterLabel`).
 */
@Directive({
  selector:
    'select[listFilterSelect], input[type=checkbox][listFilterSelect], ' +
    'input[type=date][listFilterSelect]',
  host: { '[class]': 'look' },
})
export class ListFilterSelect {
  readonly listFilterSelect = input<'' | 'sort'>('');
  private readonly field = inject<ElementRef<HTMLSelectElement | HTMLInputElement>>(ElementRef)
    .nativeElement;

  readonly isCheck = this.field.getAttribute('type') === 'checkbox';
  protected readonly look = this.isCheck
    ? ''
    : 'w-full sm:w-auto min-h-[44px] px-3 text-base border border-edge-field rounded-field ' +
      'bg-surface text-fg focus:outline-none focus:ring-2 focus:ring-primary-400 ' +
      'next:w-full next:min-h-12 next:pr-10 next:text-ellipsis ' +
      ('selectedIndex' in this.field ? OWN_ARROW : '');

  isOn(): boolean {
    if ('selectedIndex' in this.field) {
      return this.listFilterSelect() !== 'sort' && this.field.selectedIndex > 0;
    }
    return this.isCheck ? this.field.checked : this.field.value !== '';
  }

  /** Unchecks the box and tells the page, which owns the value, with the event it listens to. */
  uncheck(): void {
    if (!this.isCheck || 'selectedIndex' in this.field || !this.field.checked) return;
    this.field.checked = false;
    this.field.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/**
 * The period of a list ("Dezembro de 2026"), first in the toolbar's top row: a native `select` or
 * the `button` that opens a picker. One per toolbar; it is not counted as a filter. The stepper with
 * arrows (`<app-period-stepper listPeriod pill …>`) has its own look.
 */
@Directive({
  selector: 'select[listPeriod], button[listPeriod], app-period-stepper[listPeriod]',
  host: { '[class]': 'look()' },
})
export class ListPeriod {
  private readonly ui = inject(UiNext);
  private readonly tag = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.nodeName;
  protected readonly look = computed(() =>
    this.tag === 'APP-PERIOD-STEPPER'
      ? ''
      : (this.tag === 'SELECT' ? OWN_ARROW : '') + this.fieldLook(),
  );
  private readonly fieldLook = computed(
    () =>
      'w-full text-base text-fg cursor-pointer focus:outline-none focus-visible:ring-2 ' +
      'focus-visible:ring-inset focus-visible:ring-primary-400 ' +
      (this.ui.on()
        ? 'min-h-12 pl-5 pr-10 rounded-full font-semibold text-left text-ellipsis bg-surface'
        : 'sm:w-auto min-h-[44px] px-3 rounded-xl border border-edge-field bg-surface'),
  );
}

/** The name above a field of the "Filtros" sheet: `<label listFilters>Tipo <select …></label>`. */
@Directive({
  selector: 'label[listFilters]',
  host: { class: 'flex flex-col gap-1.5 text-sm font-medium text-fg-muted' },
})
export class ListFilterLabel {}

/** The four cards of a list (`app-list-kpis`), between the search row and the tabs. New look only. */
@Directive({ selector: '[listSummary]' })
export class ListSummary {}

let nextId = 0;

/**
 * The header of a platform list, inside `app-page-card title="Lista"` and above `app-data-list`
 * (owner decision D1, 18/11/2026). Copies the tenant's Membros/Aluguéis header:
 *
 * 1. Search (`type=search`, 44px, magnifier on the left, 16px text) + any projected
 *    `select[listFilterSelect]` on the same line (stacked on the phone).
 *    An element marked `listFiltersBelow` goes on its own line under it (fields a select opens).
 * 2. One row of situation pills (`app-filter-chip-group`, scrollable on the phone; active =
 *    solid orange). Situation only: other dimensions go in a select, never in a second pill row.
 * 3. Results count ("12 resultados", `role=status`) and "Limpar filtros" when any filter is on.
 *
 * In the new look (1) is one row at every width: period (`listPeriod`), search and the "Filtros"
 * button with the number of filters that are on. The projected selects and `listFiltersBelow` open
 * in the toolbar's own sheet. A page that keeps its own filter sheet (draft + "Aplicar") passes
 * `filterCount` and opens it on `filtersPressed`.
 *
 * An element marked `listSummary` (`app-list-kpis`) goes between (1) and (2): the page's order is
 * search row, four cards, tabs, list.
 *
 * It holds no filter state: the page owns `query`/`status` and reacts to the outputs.
 */
@Component({
  selector: 'app-list-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilterButton, FilterChipGroup, FilterSheet, ListSearchField, NgTemplateOutlet],
  host: { class: 'block min-w-0' },
  template: `
    <ng-template #period><ng-content select="[listPeriod]" /></ng-template>
    <ng-template #filters><ng-content select="select, [listFilters]" /></ng-template>
    <!-- A second line that a select opens (e.g. "Vencimento: Escolher datas" → De / Até). -->
    <ng-template #below><ng-content select="[listFiltersBelow]" /></ng-template>

    <div [class]="next() ? 'space-y-stack max-sm:space-y-4' : 'space-y-3'">
      @if (next()) {
        @if (hasTopRow()) {
        <div data-list-top class="flex items-center gap-2">
          @if (periodControl()) {
            <div
              class="min-w-0 basis-0 overflow-hidden md:visible md:grow-0 md:basis-72
                     transition-[flex-grow] duration-enter ease-ios motion-reduce:transition-none"
              [class]="searchField()?.open() ? 'grow-0 invisible' : 'grow'"
            >
              <ng-container [ngTemplateOutlet]="period" />
            </div>
          }
          @if (search()) {
            <app-list-search-field
              [fieldId]="searchId"
              [label]="searchLabel()"
              [placeholder]="searchPlaceholder()"
              [value]="draft()"
              [shares]="!!periodControl()"
              (typed)="onInput($event)"
            />
          }
          @if (hasFilters()) {
            <app-filter-button [count]="filtersOn()" (pressed)="openFilters()" />
          }
        </div>
        }
        @if (filtersOpen()) {
          <app-filter-sheet
            [applyLabel]="applyLabel()"
            (cleared)="clear()"
            (closed)="filtersOpen.set(false)"
          >
            <div data-list-selects class="flex flex-col gap-3">
              <ng-container [ngTemplateOutlet]="filters" />
              <ng-container [ngTemplateOutlet]="below" />
            </div>
          </app-filter-sheet>
        }
      } @else {
      <div class="flex flex-col sm:flex-row sm:items-center gap-3">
        @if (search()) {
          <div class="relative flex-1 min-w-0">
            <label [for]="searchId" class="sr-only">{{ searchLabel() }}</label>
            <span
              class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-fg-faint"
              aria-hidden="true"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              data-list-search
              [id]="searchId"
              type="search"
              inputmode="search"
              enterkeyhint="search"
              autocomplete="off"
              [placeholder]="searchPlaceholder()"
              [value]="draft()"
              #box
              (input)="onInput(box.value)"
              class="w-full min-h-[44px] pl-9 pr-3 text-base border border-edge-field rounded-xl
                     bg-surface text-fg placeholder:text-fg-faint
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
        }
        <div data-list-selects class="flex flex-col sm:flex-row gap-3 empty:hidden">
          <ng-container [ngTemplateOutlet]="period" />
          <ng-container [ngTemplateOutlet]="filters" />
        </div>
      </div>

      <ng-container [ngTemplateOutlet]="below" />
      }

      <!-- The four cards of the list, between the search row and the tabs. -->
      @if (next() && summary()) {
        <div data-list-summary><ng-content select="[listSummary]" /></div>
      }

      @if (statusOptions(); as options) {
        <app-filter-chip-group
          [options]="options"
          [value]="status()"
          [scrollable]="true"
          [ariaLabel]="statusLabel()"
          (selectionChange)="onStatus($event)"
        />
      }

      @if (resultCount() !== null || canClear()) {
        <div
          class="flex items-center justify-between gap-3"
          [class]="next() && !canClear() ? '' : 'min-h-[44px]'"
        >
          <p data-list-results role="status" aria-live="polite"
            class="text-xs text-fg-subtle tabular-nums next:text-sm">
            {{ resultsText() }}
          </p>
          @if (canClear()) {
            <button
              type="button"
              data-list-clear
              (click)="clear()"
              class="min-h-[44px] px-3 -mr-3 text-sm font-semibold text-fg-muted
                     hover:text-primary-700 dark:hover:text-primary-400 rounded-lg
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              Limpar filtros
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class ListToolbar<T = string> implements AfterContentChecked {
  /** Show the search field. */
  readonly search = input(true);
  readonly searchLabel = input('Buscar');
  readonly searchPlaceholder = input('Buscar…');
  /** The page's current search text. Setting it (e.g. to '') rewrites the field. */
  readonly query = input('');
  /** Milliseconds to wait after the last keystroke before `queryChange` (server search: ~300). */
  readonly searchDebounce = input(0);

  /** Situation pills. `null` = no pill row. */
  readonly statusOptions = input<readonly FilterChipOption<T>[] | null>(null);
  readonly status = input<T | null>(null);
  readonly statusLabel = input('Filtrar por situação');

  /** Records matching the current filters. `null` shows no count (the line stays only for "Limpar filtros"). */
  readonly resultCount = input<number | null>(null);
  /** Singular and plural, e.g. `['usuário', 'usuários']`. */
  readonly resultNoun = input<readonly [string, string]>(['resultado', 'resultados']);
  /** Any filter (search, pill, select) differs from its default: shows "Limpar filtros". */
  readonly filtersActive = input(false);
  /**
   * New look, only for a page that keeps its OWN filter sheet: how many of its filters are on. The
   * "Filtros" button then emits `filtersPressed` instead of opening the toolbar's sheet.
   */
  readonly filterCount = input<number | null>(null);

  readonly queryChange = output<string>();
  readonly statusChange = output<T>();
  readonly clearFilters = output<void>();
  readonly filtersPressed = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly periodControl = contentChild(ListPeriod);
  protected readonly summary = contentChild(ListSummary);
  private readonly selects = contentChildren(ListFilterSelect, { descendants: true });
  protected readonly searchField = viewChild(ListSearchField);
  protected readonly filtersOpen = signal(false);
  /** The choice lives in the native field, so it is read again after each check of the page. */
  private readonly selectsOn = signal(0);
  private readonly checksOn = signal(0);

  protected readonly hasFilters = computed(
    () => this.filterCount() !== null || this.selects().length > 0,
  );
  protected readonly hasTopRow = computed(
    () => this.search() || this.hasFilters() || this.periodControl() !== undefined,
  );
  /** No select counts while the page says no filter is on (e.g. only the order changed). */
  protected readonly filtersOn = computed(
    () =>
      this.filterCount() ?? (this.filtersActive() ? this.selectsOn() : 0) + this.checksOn(),
  );
  protected readonly canClear = computed(
    () => this.filtersActive() || (this.next() && this.checksOn() > 0),
  );
  /** Each choice in the sheet already filters the list behind it; the button says what is there. */
  protected readonly applyLabel = computed(() => {
    const count = this.resultCount();
    if (count === null) return 'Ver resultado';
    return count === 0 ? 'Nenhum resultado' : `Ver ${this.resultsText()}`;
  });

  protected readonly searchId = `list-search-${++nextId}`;
  /** What the field shows; follows `query` and the user's typing. */
  protected readonly draft = signal('');
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * `null` = the page does not know the count (e.g. a filter the server does not apply): say
   * nothing rather than "0 resultados". The line still exists for "Limpar filtros".
   */
  protected readonly resultsText = computed(() => {
    const count = this.resultCount();
    return count === null ? '' : resultsLabel(count, this.resultNoun());
  });

  constructor() {
    effect(() => {
      const q = this.query();
      untracked(() => this.draft.set(q));
    });
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  ngAfterContentChecked(): void {
    const on = this.selects().filter((field) => field.isOn());
    const checks = on.filter((field) => field.isCheck).length;
    this.checksOn.set(checks);
    this.selectsOn.set(on.length - checks);
  }

  protected openFilters(): void {
    if (this.filterCount() === null) this.filtersOpen.set(true);
    else this.filtersPressed.emit();
  }

  protected onInput(text: string): void {
    this.draft.set(text);
    this.cancel();
    const wait = this.searchDebounce();
    if (wait <= 0) {
      this.queryChange.emit(text);
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.queryChange.emit(text);
    }, wait);
  }

  protected onStatus(value: T | null): void {
    if (value !== null) this.statusChange.emit(value);
  }

  protected clear(): void {
    this.cancel();
    if (this.draft() !== '') {
      this.draft.set('');
      this.queryChange.emit('');
    }
    if (this.next()) this.selects().forEach((field) => field.uncheck());
    this.clearFilters.emit();
  }

  private cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

const COUNT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** "1 resultado", "12 resultados", "1.234 usuários". */
export function resultsLabel(count: number, noun: readonly [string, string]): string {
  return `${COUNT.format(count)} ${count === 1 ? noun[0] : noun[1]}`;
}
