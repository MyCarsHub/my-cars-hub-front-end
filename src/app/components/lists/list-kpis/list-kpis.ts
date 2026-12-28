import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { SummaryGrid } from '../../core/summary-grid/summary-grid';
import type { IconName } from '../../core/icon/icon-set';
import {
  KpiCard,
  type KpiCardTone,
  type KpiDrawing,
  type KpiParts,
  formatKpiNumber,
} from '../../kpi-card/kpi-card';

export interface ListKpi {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  /** `YYYY-MM-DD`: new look, the day is drawn in the place of the icon. */
  readonly date?: string | null;
  /** From an API answer, never computed here. `null` = the source failed: a dash. */
  readonly value: number | null;
  /** Words in the place of the number, for a card whose fact is a day ("19/02"). */
  readonly text?: string | null;
  /** `integer` by default. */
  readonly format?: 'integer' | 'brl-cents';
  readonly detail?: string | null;
  /** x of y, drawn as blocks or a ring; both must be numbers already on the page. */
  readonly parts?: KpiParts | null;
  /** By default few items are blocks and many are a ring; `ring` keeps the ring for any number. */
  readonly drawing?: KpiDrawing;
  /** Colour of the drawing on the last (dark) card; the number stays in the ink of the card. */
  readonly tone?: KpiCardTone;
  /**
   * The card is also a filter of the list: it can be pressed (`pressed`), and `true` says "Filtrando"
   * on it. Omitted = a card that only informs.
   */
  readonly selected?: boolean;
  /** Only where the approved drawing gives this card another colour than the one of its place. */
  readonly paint?: ListKpiPaint;
}

export type ListKpiPaint = (typeof PAINT)[number];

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
      [layout]="cards().length === 3 ? '3' : '4'"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-busy]="loading() ? 'true' : null"
    >
      @for (card of cards(); track card.key; let i = $index) {
        <div
          app-kpi-card
          [class.max-sm:col-span-2]="i === 2 && cards().length === 3"
          [attr.data-kpi]="card.key"
          [variant]="card.paint ?? paint[i]"
          [label]="card.label"
          [icon]="card.date ? null : card.icon"
          [value]="card.text ?? card.value"
          [numberFormat]="card.text ? null : (card.format ?? 'integer')"
          [detail]="card.detail ?? null"
          [parts]="card.parts ?? null"
          [drawing]="card.drawing ?? 'auto'"
          [tone]="card.tone ?? 'default'"
          [loading]="loading()"
          [anchored]="true"
          [valueTop]="true"
          [stagger]="i"
          [pressable]="card.selected !== undefined"
          [selected]="card.selected ?? null"
          [ariaLabel]="card.selected === undefined ? null : spoken(card)"
          (pressed)="pressed.emit(card.key)"
          placeholder="dash"
        >
          @if (card.date; as date) {
            <!-- The day is also said in the detail of the card. -->
            <span
              kpiIcon
              class="grid size-full content-center justify-items-center rounded-xl leading-none not-italic"
              [class]="(card.paint ?? paint[i]) === 'light' ? 'bg-black text-white' : 'bg-white text-black'"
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
  /** Four, as the recipe asks (`ListKpis`); fewer only for a person who may not see one of them. */
  readonly cards = input.required<readonly ListKpi[]>();
  readonly ariaLabel = input('Resumo');
  readonly loading = input(false);
  /** The `key` of a card with `selected`. */
  readonly pressed = output<string>();

  protected readonly paint = PAINT;
  protected readonly months = MONTHS;

  /** The name of a button hides what is inside it: the number and the detail go in the name. */
  protected spoken(card: ListKpi): string {
    const value =
      card.text ??
      (card.value === null ? null : formatKpiNumber(card.format ?? 'integer', card.value));
    return `Filtrar a lista: ${[card.label, value, card.detail].filter(Boolean).join(', ')}`;
  }
}
