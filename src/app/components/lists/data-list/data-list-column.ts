import type { TemplateRef } from '@angular/core';

import { formatKpiNumber } from '../../kpi-card/kpi-card';
import type { MenuCoverSource } from '../../core/actions-menu/menu-tint';
import type { StatusChipTone } from '../../core/status-chip/status-chip';
import type { CsvKind } from './data-list-csv';

export interface DataListColumn<T> {
  readonly key: string;
  /** Column header, in normal case ("Situação", never "SITUAÇÃO"). Also the card label. */
  readonly header: string;
  /**
   * `text` (default), `status` (rendered as `app-status-chip`), `money-cents` (pt-BR BRL),
   * `integer`. A `[dataListCell]` template with the same key overrides the built-in cell.
   *
   * A role/plan/kind label is a `status` column WITHOUT `tone`: it renders as a neutral chip.
   * Colour is reserved for situation (green/amber/red/…), never for who someone is.
   */
  readonly kind?: CsvKind;
  readonly value: (row: T) => string | number | null | undefined;
  /** Chip tone for `status` columns. Omitted = neutral. */
  readonly tone?: (row: T) => StatusChipTone;
  /** Right-align (numbers and money). */
  readonly end?: boolean;
  /** The table never breaks this value (a phone, a plate, a document number). */
  readonly nowrap?: boolean;
  /** The row's title on the phone card (one per list; first column when none is marked). */
  readonly primary?: boolean;
  /** Skip this column in the CSV (e.g. an actions-only or presentational column). */
  readonly noExport?: boolean;
  /**
   * With `fit`, the table drops this column FIRST when not every column fits, before turning
   * into cards; a line under the table names what left. The cards and the CSV keep it.
   */
  readonly optional?: boolean;
  /**
   * New look, where this column goes in the phone row: `end` = beside the title (the amount),
   * `line` = in the running line under the title, without its header (a situation chip with a tone
   * goes there by itself), `below` = a line of its own right under the title (the driver of a
   * rental), `none` = only in the table and the CSV: the value must be on the record's own page.
   * Omitted = header and value.
   */
  readonly card?: 'end' | 'line' | 'below' | 'none';
  /**
   * A row without this value is normal (an act with no amount): the table leaves the cell empty,
   * and the phone row of the new look leaves the column out, instead of a dash.
   */
  readonly blank?: boolean;
  /** Words before the value in the running line ("Caução R$ 500,00"), which has no headers. */
  readonly cardLabel?: string;
}

/** What a `[dataListCell]` template receives: the row, and `card` = drawn in a phone row. */
export interface DataListCellContext {
  readonly $implicit: unknown;
  readonly card: boolean;
}

/** One value of one row, ready to draw. */
export interface DataListCellView {
  readonly column: DataListColumn<unknown>;
  readonly text: string;
  readonly custom: TemplateRef<DataListCellContext> | null;
}

/** Whose actions the row menu shows, on top of its sheet (new look, phone and tablet). */
export interface DataListMenuHeader {
  readonly heading: string;
  readonly subtitle?: string | null;
  /** Address of the record's photo. */
  readonly photo?: string | null;
  /** The menu opens as a cover: the row's picture grows and its colour paints the panel. */
  readonly cover?: MenuCoverSource;
}

/** A row, ready to draw in the table and in the card. */
export interface DataListRowView {
  readonly row: unknown;
  readonly id: string | number;
  /** The words above this row, when a new group starts here. */
  readonly group: string | null;
  readonly cells: readonly DataListCellView[];
  readonly title: DataListCellView;
  /** Labelled pairs of the card: every other column (in the new look, without the placed ones). */
  readonly rest: readonly DataListCellView[];
  readonly end: readonly DataListCellView[];
  readonly line: readonly DataListCellView[];
  readonly below: readonly DataListCellView[];
  /** The kebab's accessible name for this row. */
  readonly actionsLabel: string;
  readonly menuHeader: DataListMenuHeader | null;
  /** `false` = this row draws no kebab (the table keeps the empty cell so columns stay aligned). */
  readonly hasActions: boolean;
}

/** What a cell without a value shows. */
export const NO_VALUE = '—';

export function cellText(column: DataListColumn<unknown>, row: unknown): string {
  const raw = column.value(row);
  if (raw === null || raw === undefined || raw === '') return column.blank ? '' : NO_VALUE;
  if (column.kind === 'money-cents') return formatKpiNumber('brl-cents', Number(raw));
  if (column.kind === 'integer') return formatKpiNumber('integer', Number(raw));
  return String(raw);
}
