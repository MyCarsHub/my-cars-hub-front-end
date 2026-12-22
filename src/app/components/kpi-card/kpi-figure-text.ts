import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { KpiFigure } from './kpi-figure';

/**
 * The value of a KPI card in the new look: number big, unit small. What is READ is the whole text,
 * once (`sr-only`); the parts are only drawing (`aria-hidden`), or a screen reader would say "R$",
 * "3.292" and ",00" as three things.
 *
 * The number never breaks. What wraps is what is around it: the words after it go below, and "R$"
 * stays above when both do not fit on a line (`figureSize`). The empty `before:` keeps the first
 * line as tall as the biggest number, so the numbers of a row share one baseline.
 */
@Component({
  selector: 'app-kpi-figure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block' },
  template: `
    @if (figure().words) {
      <span [class]="number">{{ text() }}</span>
    } @else {
      <span class="sr-only">{{ text() }}</span>
      <span
        aria-hidden="true"
        class="flex flex-wrap items-baseline whitespace-pre before:w-0 before:content-['_']"
        data-kpi-figure
      >
        @if (figure().lead) {
          <span [class]="number">{{ figure().sign }}<span [class]="unit">{{ figure().lead }}</span></span>
        }
        <span [class]="number">{{ figure().main }}<span [class]="unit">{{ figure().tail }}</span></span>
        @if (figure().note) {
          <span class="flex min-w-0 text-[length:var(--kpi-fit)]">
            <span class="min-w-0 whitespace-normal break-words" [class]="unit" data-kpi-note>{{ figure().note }}</span>
          </span>
        }
      </span>
    }
  `,
})
export class KpiFigureText {
  readonly figure = input.required<KpiFigure>();
  /** The same value, whole. */
  readonly text = input.required<string>();

  protected readonly number = 'tracking-figure text-[length:var(--kpi-fit)]';
  protected readonly unit = 'text-unit font-medium tracking-normal';
}
