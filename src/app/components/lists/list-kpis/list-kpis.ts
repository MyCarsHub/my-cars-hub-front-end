import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { SummaryGrid } from '../../core/summary-grid/summary-grid';
import type { IconName } from '../../core/icon/icon-set';
import { KpiCard, type KpiCardTone, type KpiParts } from '../../kpi-card/kpi-card';

export interface ListKpi {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  /** `YYYY-MM-DD`: new look, the day is drawn in the place of the icon. */
  readonly date?: string | null;
  /** From an API answer, never computed here. `null` = the source failed: a dash. */
  readonly value: number | null;
  /** `integer` by default. */
  readonly format?: 'integer' | 'brl-cents';
  readonly detail?: string | null;
  /** x of y, drawn as blocks or a ring; both must be numbers already on the page. */
  readonly parts?: KpiParts | null;
  /** Colour of the drawing on the last (dark) card; the number stays in the ink of the card. */
  readonly tone?: KpiCardTone;
}

export type ListKpis = readonly [ListKpi, ListKpi, ListKpi, ListKpi];

/** Both numbers known and possible, or nothing: a card never draws a guess. */
export function partsOf(done: number | null, of: number | null): KpiParts | null {
  return done !== null && of !== null && of > 0 && done <= of ? { done, of } : null;
}

/** The colour belongs to the PLACE, not to the number: every list of the app reads the same. */
const PAINT = ['primary', 'light', 'blue', 'white'] as const;

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * The four cards at the top of a list, in the recipe's order of colours: orange, white, blue and
 * dark; two per line on the phone. Goes in the toolbar's summary slot:
 *
 * ```html
 * <app-list-toolbar …>
 *   <app-list-kpis listSummary ariaLabel="Resumo da frota" [cards]="kpis()" [loading]="…" />
 * </app-list-toolbar>
 * ```
 */
@Component({
  selector: 'app-list-kpis',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, SummaryGrid],
  host: { class: 'block' },
  template: `
    <section
      app-summary-grid
      [attr.aria-label]="ariaLabel()"
      [attr.aria-busy]="loading() ? 'true' : null"
    >
      @for (card of cards(); track card.key; let i = $index) {
        <div
          app-kpi-card
          [attr.data-kpi]="card.key"
          [variant]="paint[i]"
          [label]="card.label"
          [icon]="card.date ? null : card.icon"
          [value]="card.value"
          [numberFormat]="card.format ?? 'integer'"
          [detail]="card.detail ?? null"
          [parts]="card.parts ?? null"
          [tone]="card.tone ?? 'default'"
          [loading]="loading()"
          [anchored]="true"
          [valueTop]="true"
          [stagger]="i"
          placeholder="dash"
        >
          @if (card.date; as date) {
            <!-- The day is also said in the detail of the card. -->
            <span
              kpiIcon
              class="grid size-full content-center justify-items-center rounded-xl bg-white leading-none text-black not-italic"
              aria-hidden="true"
              data-kpi-date
            >
              <b class="text-lg/5 font-medium tabular-nums">{{ +date.slice(8, 10) }}</b>
              <small class="text-xs/3">{{ months[+date.slice(5, 7) - 1] }}</small>
            </span>
          }
        </div>
      }
    </section>
  `,
})
export class ListKpiCards {
  readonly cards = input.required<ListKpis>();
  readonly ariaLabel = input('Resumo');
  readonly loading = input(false);

  protected readonly paint = PAINT;
  protected readonly months = MONTHS;
}
