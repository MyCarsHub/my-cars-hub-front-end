import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { KpiFigure } from './kpi-figure';

/**
 * The value of a KPI card in the new look: number big, unit small. What is READ is the whole text,
 * once (`sr-only`); the parts are only drawing (`aria-hidden`), or a screen reader would say "R$",
 * "3.292" and ",00" as three things.
 *
 * The number never breaks. What wraps is what is around it: the words after it go below, and "R$"
 * stays above when both do not fit on a line (`figureSize`). The empty `before:` keeps the first
 * line as tall as the biggest number, so the numbers of a row share one baseline.
 *
 * While it counts, each part takes the width of its FINAL text (drawn hidden, `data-kpi-room`) and
 * the frame on screen takes none, so the number never changes line on the way.
 */
@Component({
  selector: 'app-kpi-figure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block' },
  template: `
    @if (final().words) {
      <span [class]="number">{{ text() }}</span>
    } @else {
      <span class="sr-only">{{ text() }}</span>
      <span
        aria-hidden="true"
        class="flex flex-wrap items-baseline whitespace-pre before:w-0 before:content-['_']"
        data-kpi-figure
      >
        @for (part of parts(); track $index) {
          @if (part.counting) {
            <span [class]="number"
              ><span class="block w-0">{{ part.big }}<span [class]="unit">{{ part.small }}</span></span
              ><span class="block h-0 overflow-hidden invisible" data-kpi-room>{{ part.endBig }}<span [class]="unit">{{ part.endSmall }}</span></span
            ></span>
          } @else {
            <span [class]="number">{{ part.big }}<span [class]="unit">{{ part.small }}</span></span>
          }
        }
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
  /** The value the count-up ends on. It decides the wrap; `figure` is only the frame on screen. */
  readonly final = input.required<KpiFigure>();

  /** "-R$" and "3.292,00", each a big text with a small one after it. */
  protected readonly parts = computed(() => {
    const now = this.figure();
    const end = this.final();
    const all = [
      { big: now.sign, small: now.lead, endBig: end.sign, endSmall: end.lead },
      { big: now.main, small: now.tail, endBig: end.main, endSmall: end.tail },
    ];
    return all
      .filter((p, i) => i > 0 || p.small || p.endSmall)
      .map((p) => ({ ...p, counting: p.big !== p.endBig || p.small !== p.endSmall }));
  });

  protected readonly number = 'tracking-figure text-[length:var(--kpi-fit)]';
  protected readonly unit = 'text-unit font-medium tracking-normal';
}
