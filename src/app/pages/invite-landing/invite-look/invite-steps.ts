import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * "Passo 2 de 3 · 33% pronto" and the bars. What counts as done is what is behind the person: the
 * current step is half painted. The bars are decoration; the text and the value are what is read.
 */
@Component({
  selector: 'app-invite-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'iv-steps',
    role: 'progressbar',
    'aria-valuemin': '1',
    '[attr.aria-valuenow]': 'current()',
    '[attr.aria-valuemax]': 'total()',
    '[attr.aria-label]': 'label()',
  },
  template: `
    <p>
      <span>{{ label() }}</span>
      @if (percent() > 0) {
        <b>{{ percent() }}% pronto</b>
      }
    </p>
    <div class="iv-bars" aria-hidden="true">
      @for (n of bars(); track n) {
        <i [class.iv-ok]="n < current()" [class.iv-now]="n === current()"></i>
      }
    </div>
  `,
})
export class InviteSteps {
  readonly current = input.required<number>();
  readonly total = input.required<number>();
  protected readonly bars = computed(() => Array.from({ length: this.total() }, (_, i) => i + 1));
  protected readonly label = computed(() => `Passo ${this.current()} de ${this.total()}`);
  protected readonly percent = computed(() =>
    Math.round(((this.current() - 1) / this.total()) * 100),
  );
}
