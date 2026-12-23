import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  TemplateRef,
  computed,
  contentChild,
  contentChildren,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';
import { ActionsMenu } from '../../core/actions-menu/actions-menu';
import { Icon } from '../../core/icon/icon';
import { CHOICE_FILL } from '../../core/selection-marker/selection-marker';
import { StatusChip, type StatusChipTone } from '../../core/status-chip/status-chip';
import { DataListCard } from './data-list-card';
import {
  NO_VALUE,
  cellText,
  type DataListCellContext,
  type DataListCellView,
  type DataListColumn,
  type DataListMenuHeader,
  type DataListRowView,
} from './data-list-column';
import { buildCsv, downloadCsv, type CsvColumn } from './data-list-csv';
import { DataListFitMeter, joinPt } from './data-list-fit';
import { DataListPager } from './data-list-pager';
import { DataListSkeleton, DataListState, type DataListStateKind } from './data-list-state';

export type { DataListColumn, DataListMenuHeader } from './data-list-column';
export { fitLayout, joinPt, type DataListFit } from './data-list-fit';
export { pagerLabel } from './data-list-pager';

/** Below this width the rows become stacked cards; from it up they are a table. */
export type DataListBreakpoint = 'sm' | 'md' | 'lg';

/**
 * `<ng-template dataListCell="status" let-row let-card="card">` — custom cell for one column key.
 * `card` is true in a phone row, for a cell that says less there than in the table.
 */
@Directive({ selector: 'ng-template[dataListCell]' })
export class DataListCell {
  readonly key = input.required<string>({ alias: 'dataListCell' });
  readonly template = inject<TemplateRef<DataListCellContext>>(TemplateRef);
}

/**
 * `<ng-template dataListLeading let-row>` — the picture of a row (photo, initials, icon; 48px), left
 * of the title in the table and in the phone row. New look only: today's list has no picture.
 */
@Directive({ selector: 'ng-template[dataListLeading]' })
export class DataListLeading {
  readonly template = inject<TemplateRef<{ $implicit: unknown }>>(TemplateRef);
}

/** `<ng-template dataListActions let-row>` — the menu items (buttons role=menuitem) of a row's kebab. */
@Directive({ selector: 'ng-template[dataListActions]' })
export class DataListActions {
  readonly template = inject<TemplateRef<{ $implicit: unknown }>>(TemplateRef);
}

/**
 * Literal class strings per breakpoint (Tailwind only generates classes it can read in source).
 * `table` = the table wrapper, `cards` = the phone card list.
 */
const LAYOUT: Record<DataListBreakpoint, { table: string; cards: string }> = {
  sm: { table: 'hidden sm:block', cards: 'sm:hidden' },
  md: { table: 'hidden md:block', cards: 'md:hidden' },
  lg: { table: 'hidden lg:block', cards: 'lg:hidden' },
};

/**
 * No lines at all, outlines included (owner rule "sem linhas entre informações"): the record
 * stands out by FILL in light — the list area is the muted surface and each record the plain
 * surface (white), separated by the area showing through the space between them.
 *
 * Dark has TWO tones only (owner rule, 19/11/2026: page #000000, card #0E0E0E): the muted area
 * and the record both resolve to the card tone, so the list sits on the card and records are
 * apart by SPACE alone. Hover/press never paint a grey there: the row text brightens on hover
 * and a pressed card dims, the same opacity/text cues the rest of the app uses.
 */
const AREA = 'bg-surface-muted rounded-2xl p-2';
const ROW_FILL = 'bg-surface';
const CARD_PRESS = 'active:bg-surface-sunken dark:active:opacity-70';

/** Each table cell paints its slice of the row's box; the ends round the row. */
const CELL_BOX =
  `${ROW_FILL} first:rounded-l-xl last:rounded-r-xl ` +
  'transition-colors duration-150 motion-reduce:transition-none';
const CELL_HOVER = 'group-hover:bg-surface-sunken dark:group-hover:text-fg-strong';

const CARD_BOX =
  `${ROW_FILL} rounded-xl p-4 min-w-0 transition-[background-color,opacity] duration-150 ` +
  'motion-reduce:transition-none';

/**
 * New look: no box per record. On the phone each one is text on the page, apart by space; the table
 * is one card. Hover brightens the text and a press dims the row, never a grey.
 */
const NEXT_TABLE = 'rounded-3xl bg-surface pt-1 pb-3';
/**
 * Two columns once each has 20rem, never three. By the size of the tracks and not by a container
 * query: a query container around the kebab displaces its `fixed` menu in older Safari.
 */
const NEXT_CARDS =
  'grid gap-x-8 gap-y-6 py-1 ' +
  'grid-cols-[repeat(auto-fill,minmax(min(100%,max(20rem,50%_-_1rem)),1fr))]';
const NEXT_CARD = 'flex items-start min-w-0 transition-opacity duration-tap motion-reduce:transition-none';

const EXPORT =
  'inline-flex items-center min-h-[44px] sm:min-h-[36px] px-4 rounded-xl bg-surface-sunken text-fg-body text-sm font-semibold hover:bg-surface-strong dark:hover:bg-transparent dark:hover:text-fg-strong transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-50';
const NEXT_EXPORT =
  `inline-flex items-center min-h-[44px] px-5 rounded-full ${CHOICE_FILL} text-fg text-sm ` +
  'font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-primary-400 disabled:opacity-50';

function titleHeader(title: DataListCellView): DataListMenuHeader | null {
  return title.custom || title.text === NO_VALUE ? null : { heading: title.text };
}

/** Chips first; a value the row does not have is left out, for the line has no header to explain it. */
function runningLine(cells: readonly DataListCellView[]): readonly DataListCellView[] {
  const present = cells.filter((c) => c.custom !== null || c.text !== NO_VALUE);
  const isChip = (c: DataListCellView): boolean => c.column.kind === 'status';
  return [...present.filter(isChip), ...present.filter((c) => !isChip(c))];
}

/**
 * The platform list (owner decision D1, 18/11/2026). One list, two layouts from the SAME column
 * config: a table from `cardsBelow` up, stacked cards below it (default `sm` = 640px).
 *
 * - The list area is the muted surface; every record is its own row in the plain surface (white
 *   in light; in dark both are the card tone), separated by SPACE only. No line anywhere: no
 *   divider, no `divide-*`, no outline around a row.
 * - Headers are normal case. Status is `app-status-chip` (tinted, no dot); a column without
 *   `tone` is a neutral chip (roles, plans).
 * - Row actions are the kebab (`app-actions-menu`); use `[dataListMenuItem]` on each item.
 * - States: `loading` = skeleton rows + `aria-busy`; `error` = the message and "Tentar de novo"
 *   (`retry`); no rows with `filtered` = `noMatchText` and "Limpar filtros" (`clearFilters`); no
 *   rows = icon + `emptyText` (+ an optional `[dataListEmptyAction]` link/button);
 *   `page`/`totalPages` = Anterior/Próxima footer.
 * - New look: rows are not boxes on the phone; `[dataListLeading]` gives them a picture and a
 *   column's `card` says where its value goes.
 * - "Exportar" writes the rows it was given (the filtered ones) as CSV.
 *
 * The envelope (`app-page-card title="Lista"`) and the search/filter header (`app-list-toolbar`)
 * live outside: see `components/lists/list-toolbar/list-toolbar.ts`.
 */
@Component({
  selector: 'app-data-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    ActionsMenu,
    DataListCard,
    DataListPager,
    DataListSkeleton,
    DataListState,
    Icon,
    StatusChip,
  ],
  host: { class: 'block min-w-0' },
  template: `
    @if (exportFilename()) {
      <div class="flex justify-end mb-3">
        <button
          type="button"
          data-export
          [class]="next() ? nextExport : exportButton"
          [disabled]="loading() || !rows().length"
          (click)="exportCsv()"
        >
          Exportar
        </button>
      </div>
    }

    <div
      [attr.aria-busy]="loading()"
      class="min-w-0"
      [class.relative]="fit()"
    >
      @if (loading()) {
        <div dataListSkeleton [area]="area" [wide]="pictureShape() === 'wide'"></div>
      } @else if (state(); as kind) {
        <div
          [dataListState]="kind"
          [attr.data-empty]="kind === 'error' ? null : ''"
          [attr.data-error]="kind === 'error' ? '' : null"
          [text]="stateText()"
          (solve)="kind === 'error' ? retry.emit() : clearFilters.emit()"
        >
          @if (kind === 'empty') {
            <ng-content select="[dataListEmptyAction]" />
          }
        </div>
      } @else {
        <!-- Table: from cardsBelow up, never scrolling the page. With fit it never scrolls at all:
             it drops its optional columns, then hands over to the cards (staying laid out, unseen,
             to keep measuring). Without fit it scrolls inside itself as the last resort. -->
        <div
          #tableWrap
          data-table-wrap
          class="overflow-x-auto min-w-0"
          [class]="(next() ? nextTable : 'sm:px-3 ' + area) + ' ' + tableLayout()"
          [attr.aria-hidden]="fit() && fitMode() === 'cards' ? 'true' : null"
          [attr.data-fit]="fit() ? fitMode() : null"
        >
          <table
            data-table
            class="w-full text-sm"
            [class]="next() ? '' : 'border-separate border-spacing-y-2 -my-2'"
          >
            <caption class="sr-only">
              {{ ariaLabel() }}
            </caption>
            <thead>
              <tr>
                @for (col of columns(); track col.key) {
                  <th
                    scope="col"
                    class="pt-1 pb-0 text-xs font-medium text-fg-subtle next:pt-4 next:pb-1 next:first:pl-5"
                    [attr.data-optional]="col.optional ? '' : null"
                    [class.hidden]="dropped(col)"
                    [class.px-4]="!tight()"
                    [class.px-3]="tight()"
                    [class.text-left]="!col.end"
                    [class.text-right]="col.end"
                  >
                    {{ col.header }}
                  </th>
                }
                @if (actions()) {
                  <th scope="col" class="w-12 px-2"><span class="sr-only">Ações</span></th>
                }
              </tr>
            </thead>
            <tbody>
              @for (r of rendered(); track r.id; let i = $index) {
                <tr
                  data-row
                  class="group"
                  [attr.aria-current]="selected(r.id) ? 'true' : null"
                  [class.cursor-pointer]="rowTarget()"
                  [class.enter-up]="animateRows()"
                  [style.--stagger-i]="animateRows() ? i : null"
                  (click)="onRowClick($event, r.row)"
                >
                  @for (c of r.cells; track c.column.key) {
                    <td
                      class="text-fg-body align-middle next:first:pl-5 group-aria-[current=true]:bg-fg/[0.06]
                             group-aria-[current=true]:first:rounded-l-2xl"
                      [class]="cellClass()"
                      [class.hidden]="dropped(c.column)"
                      [class.px-4]="!tight()"
                      [class.py-3]="!dense()"
                      [class.px-3]="tight()"
                      [class.py-2]="dense()"
                      [class.whitespace-nowrap]="dense() || c.column.nowrap"
                      [class.text-right]="c.column.end"
                      [class.tabular-nums]="c.column.end"
                    >
                      <ng-container
                        [ngTemplateOutlet]="picture() && c === r.title ? pictured : cellTpl"
                        [ngTemplateOutletContext]="{ $implicit: c, row: r.row }"
                      />
                    </td>
                  }
                  @if (actions(); as menu) {
                    <td class="px-2 py-1 text-right align-middle group-aria-[current=true]:bg-fg/[0.06]
                               group-aria-[current=true]:rounded-r-2xl" [class]="cellClass()">
                      @if (r.hasActions) {
                        <app-actions-menu
                          [label]="r.actionsLabel"
                          [heading]="r.menuHeader?.heading ?? null"
                          [subtitle]="r.menuHeader?.subtitle ?? null"
                          [photo]="r.menuHeader?.photo ?? null"
                        >
                          <ng-container
                            [ngTemplateOutlet]="menu.template"
                            [ngTemplateOutletContext]="{ $implicit: r.row }"
                          />
                        </app-actions-menu>
                      } @else if (chevron()) {
                        <span class="inline-grid size-11 place-items-center text-fg-subtle">
                          <app-icon name="chevron-right" [size]="20" />
                        </span>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (droppedNote(); as note) {
          <!-- Nothing leaves in silence: the table names the columns it left out at this width. -->
          <p data-dropped-columns class="mt-2 text-xs text-fg-subtle" [class]="layout().table">{{ note }}</p>
        }

        <!-- Cards: below cardsBelow (the phone); with fit, also wherever the table does not fit. -->
        <ul
          data-cards
          [class]="(next() ? nextCards : 'space-y-2 ' + area) + ' ' + cardsLayout()"
          [attr.aria-label]="ariaLabel()"
        >
          @for (r of rendered(); track r.id; let i = $index) {
            <li
              data-card
              [dataListCard]="r"
              [cell]="cellTpl"
              [picture]="picture() ?? null"
              [menu]="actions()?.template ?? null"
              [chevron]="chevron()"
              [class]="cardClass()"
              [class.cursor-pointer]="rowTarget()"
              [class.enter-up]="animateRows()"
              [style.--stagger-i]="animateRows() ? i : null"
              (click)="onRowClick($event, r.row)"
            ></li>
          }
        </ul>
      }

      @if (showPager()) {
        <nav
          dataListPager
          [page]="page() ?? 0"
          [totalPages]="totalPages() ?? 0"
          [total]="total()"
          [shown]="rows().length"
          [noun]="itemNoun()"
          [loading]="loading()"
          (pageChange)="pageChange.emit($event)"
        ></nav>
      }
    </div>

    <ng-template #pictured let-c let-row="row">
      <div class="flex items-center gap-2.5">
        <div class="shrink-0">
          <ng-container
            [ngTemplateOutlet]="picture() ?? null"
            [ngTemplateOutletContext]="{ $implicit: row }"
          />
        </div>
        <div class="min-w-0">
          <ng-container
            [ngTemplateOutlet]="cellTpl"
            [ngTemplateOutletContext]="{ $implicit: c, row }"
          />
        </div>
      </div>
    </ng-template>

    <ng-template #cellTpl let-c let-row="row" let-card="card">
      @if (c.custom) {
        <ng-container [ngTemplateOutlet]="c.custom" [ngTemplateOutletContext]="{ $implicit: row, card: !!card }" />
      } @else if (c.column.kind === 'status') {
        <app-status-chip size="sm" [tone]="tone(c.column, row)">{{ c.text }}</app-status-chip>
      } @else {
        {{ c.text }}
      }
    </ng-template>
  `,
})
export class DataList<T = unknown> {
  readonly columns = input.required<readonly DataListColumn<T>[]>();
  readonly rows = input.required<readonly T[]>();
  /** Stable id of a row, for `track`. Defaults to the row index. */
  readonly rowId = input<(row: T, index: number) => string | number>((_, i) => i);
  readonly loading = input(false);
  readonly emptyText = input('Nada por aqui.');
  /** The load failed: the message, in place of the rows. `null` (default) = no error. */
  readonly error = input<string | null>(null);
  /** A search or filter is on, so no rows means "nothing matches", not "nothing exists yet". */
  readonly filtered = input(false);
  readonly noMatchText = input('Nada encontrado com esses filtros.');
  readonly ariaLabel = input('Lista');
  /**
   * Accessible name of each row's kebab. A string names every kebab the same ("Mais ações", the
   * default); a function names each one after its row ("Ações da cobrança de Ana"), so a screen
   * reader can tell twenty kebabs apart.
   */
  readonly actionsLabel = input<string | ((row: T) => string)>('Mais ações');
  /**
   * New look: the record on top of the menu's sheet. `null` (default) = the row's title, when it is
   * plain text; a title drawn by a template says nothing here, and the sheet keeps `actionsLabel`.
   */
  readonly menuHeader = input<((row: T) => DataListMenuHeader) | null>(null);
  /**
   * Which rows draw a kebab. `null` (default) = every row, as before. A row for which it returns
   * `false` has no kebab at all, instead of a menu with nothing to do in it (e.g. a read-only
   * profile, or a record in a state with no action).
   */
  readonly hasActions = input<((row: T) => boolean) | null>(null);
  /**
   * Opt-in entry motion: each row/card rises 8px and fades in, 40ms apart (capped at 8 rows, the
   * shared `.enter-up` utility in `styles.css`). Only rows that are NEW to the list animate (rows
   * are tracked by `rowId`), so a page change or a filter replays it and a re-render does not.
   * `prefers-reduced-motion` turns it off. Default `false`: existing lists render as before.
   */
  readonly animateRows = input(false);
  /** File name for the CSV; `null` hides the Exportar button. */
  readonly exportFilename = input<string | null>(null);
  /** New look: the picture's outline while the rows load, a circle or a photo of a vehicle. */
  readonly pictureShape = input<'circle' | 'wide'>('circle');
  /** Rows become cards BELOW this breakpoint. Default `sm` (phones, < 640px). */
  readonly cardsBelow = input<DataListBreakpoint>('sm');

  /**
   * The whole row is a pointer target (mouse and touch): a click outside any link, button or menu
   * item emits `rowActivate`. Keyboard users keep the row's own link (the name) as the ONE tab
   * stop, so the row itself is deliberately not focusable.
   */
  readonly rowTarget = input(false);
  /** New look, table only: the `rowId` of the record open beside the list. Its row is highlighted. */
  readonly selectedId = input<string | number | null>(null);
  /** New look: a row that opens and has no kebab ends in an arrow. */
  readonly chevron = input(false);
  /** Linhas baixas (~56px) e células sem quebra, para tabelas largas ao lado de outros blocos. */
  readonly dense = input(false);
  /**
   * The table shows only while it FITS the list's own width (measured, so the sidebar, the data
   * and the card it sits in all count, not only the viewport): when it would not, it first drops
   * the `optional` columns (and says so under it), then turns into the cards. No horizontal
   * scroll, inside or outside. Below `cardsBelow` the cards show as before. Default `false`.
   */
  readonly fit = input(false);

  /**
   * Server pagination. `page` is 0-based; the footer shows when `totalPages > 1`. The list does
   * not page by itself: it emits `pageChange` with the target page and the page reloads.
   */
  readonly page = input<number | null>(null);
  readonly totalPages = input<number | null>(null);
  /** Total records across all pages (the "87 usuários" in the footer). Optional. */
  readonly total = input<number | null>(null);
  /** Singular and plural noun for the footer count, e.g. `['usuário', 'usuários']`. */
  readonly itemNoun = input<readonly [string, string]>(['registro', 'registros']);

  readonly exported = output<string>();
  readonly rowActivate = output<T>();
  readonly pageChange = output<number>();
  /** "Tentar de novo" in the error state. */
  readonly retry = output<void>();
  /** "Limpar filtros" when nothing matches. */
  readonly clearFilters = output<void>();

  protected readonly cellDefs = contentChildren(DataListCell);
  protected readonly actions = contentChild(DataListActions);
  private readonly leading = contentChild(DataListLeading);

  protected readonly next = inject(UiNext).on;
  /** 12px at the sides of a cell: with 16 the table of Aluguéis loses a column at 1440. */
  protected readonly tight = computed(() => this.dense() || this.next());
  protected readonly picture = computed(() => (this.next() ? this.leading()?.template : undefined));
  protected readonly area = AREA;
  protected readonly nextTable = NEXT_TABLE;
  protected readonly nextCards = NEXT_CARDS;
  protected readonly exportButton = EXPORT;
  protected readonly nextExport = NEXT_EXPORT;
  protected readonly cellClass = computed(() => {
    if (this.next()) return this.rowTarget() ? 'group-hover:text-fg-strong' : '';
    return this.rowTarget() ? `${CELL_BOX} ${CELL_HOVER}` : CELL_BOX;
  });
  protected readonly cardClass = computed(() => {
    if (this.next()) return this.rowTarget() ? `${NEXT_CARD} active:opacity-70` : NEXT_CARD;
    return this.rowTarget() ? `${CARD_BOX} ${CARD_PRESS}` : CARD_BOX;
  });

  protected selected(id: string | number): boolean {
    return this.next() && this.selectedId() !== null && this.selectedId() === id;
  }

  /** What replaces the rows, if anything does. */
  protected readonly state = computed<DataListStateKind | null>(() => {
    if (this.error() !== null) return 'error';
    if (this.rows().length) return null;
    return this.filtered() ? 'no-match' : 'empty';
  });
  protected readonly stateText = computed(() => {
    if (this.state() === 'error') return this.error() ?? '';
    return this.state() === 'no-match' ? this.noMatchText() : this.emptyText();
  });

  protected readonly layout = computed(() => LAYOUT[this.cardsBelow()] ?? LAYOUT.sm);

  private readonly tableWrap = viewChild<ElementRef<HTMLElement>>('tableWrap');
  /**
   * In `cards` the table stays laid out at the list's width to keep measuring, but out of the
   * flow, unseen and out of reach (`invisible` takes it off the accessibility tree and the Tab).
   */
  protected readonly tableLayout = computed(() =>
    this.fit() && this.fitMode() === 'cards'
      ? `${this.layout().table} absolute inset-x-0 top-0 h-0 invisible pointer-events-none`
      : this.layout().table,
  );
  protected readonly cardsLayout = computed(() =>
    this.fit() && this.fitMode() === 'cards' ? '' : this.layout().cards,
  );

  protected readonly droppedNote = computed(() => {
    if (!this.fit() || this.fitMode() !== 'compact') return null;
    const names = this.columns()
      .filter((c) => c.optional)
      .map((c) => c.header);
    return names.length ? `Sem espaço nesta largura para ${joinPt(names)}` : null;
  });

  protected dropped(column: { readonly optional?: boolean }): boolean {
    return !!column.optional && this.fit() && this.fitMode() === 'compact';
  }

  protected readonly rendered = computed<DataListRowView[]>(() => {
    const cols = this.columns() as readonly DataListColumn<unknown>[];
    const defs = new Map(this.cellDefs().map((d) => [d.key(), d.template]));
    const idOf = this.rowId() as (row: unknown, index: number) => string | number;
    const label = this.actionsLabel() as string | ((row: unknown) => string);
    const header = this.menuHeader() as ((row: unknown) => DataListMenuHeader) | null;
    const can = this.hasActions() as ((row: unknown) => boolean) | null;
    const primary = cols.find((c) => c.primary) ?? cols[0];
    return (this.rows() as readonly unknown[]).map((row, i) => {
      const cells = cols.map((column) => ({
        column,
        text: cellText(column, row),
        custom: defs.get(column.key) ?? null,
      }));
      const title = cells.find((c) => c.column === primary) ?? cells[0];
      const others = cells.filter((c) => c !== title);
      const place = (c: DataListCellView): DataListColumn<unknown>['card'] => {
        if (!this.next()) return undefined;
        const chip = c.column.kind === 'status' && c.column.tone !== undefined;
        return c.column.card ?? (chip ? 'line' : undefined);
      };
      return {
        row,
        id: idOf(row, i),
        cells,
        title,
        rest: others.filter((c) => place(c) === undefined),
        end: others.filter((c) => place(c) === 'end'),
        line: runningLine(others.filter((c) => place(c) === 'line')),
        below: others.filter((c) => place(c) === 'below'),
        actionsLabel: typeof label === 'function' ? label(row) : label,
        menuHeader: header ? header(row) : titleHeader(title),
        hasActions: can ? can(row) : true,
      };
    });
  });

  private readonly fitMeter = new DataListFitMeter({
    wrap: this.tableWrap,
    enabled: this.fit,
    content: this.rendered,
  });
  protected readonly fitMode = this.fitMeter.mode;

  protected readonly showPager = computed(() => {
    const pages = this.totalPages();
    return this.page() !== null && pages !== null && pages > 1 && this.state() === null;
  });

  protected onRowClick(event: Event, row: unknown): void {
    if (!this.rowTarget()) return;
    const target = event.target;
    // Links, buttons, form controls and kebab items own their clicks.
    if (target instanceof Element && target.closest('a, button, input, select, textarea, [role="menuitem"]')) return;
    this.rowActivate.emit(row as T);
  }

  protected tone(column: DataListColumn<unknown>, row: unknown): StatusChipTone {
    return column.tone?.(row) ?? 'neutral';
  }

  /** The CSV of the rows currently given (the filtered ones). */
  csvText(): string {
    return buildCsv(this.csvColumns(), this.rows());
  }

  protected exportCsv(): void {
    const name = this.exportFilename();
    if (!name) return;
    downloadCsv(name, this.csvText());
    this.exported.emit(name);
  }

  private csvColumns(): CsvColumn<T>[] {
    return this.columns()
      .filter((c) => !c.noExport)
      .map((c) => ({ key: c.key, header: c.header, kind: c.kind, value: c.value }));
  }
}
