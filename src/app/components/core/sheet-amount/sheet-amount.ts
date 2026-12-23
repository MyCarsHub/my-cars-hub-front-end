import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatBrl } from '../../../pipes/brl.pipe';
import { splitFigure } from '../../kpi-card/kpi-figure';

/**
 * O valor de um popup de dinheiro: o número grande, o "R$" e os centavos pequenos ao lado. O texto
 * é o mesmo do `brl`, então o leitor de tela e quem copia leem "R$ 1.234,56" inteiro.
 */
@Component({
  selector: 'app-sheet-amount',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block text-figure font-medium tabular-nums text-fg whitespace-nowrap' },
  template: `<span class="text-unit text-fg-muted">{{ figure().lead }}</span
    >{{ figure().main }}<span class="text-unit text-fg-muted">{{ figure().tail }}</span>`,
})
export class SheetAmount {
  readonly cents = input.required<number>();
  protected readonly figure = computed(() => splitFigure(formatBrl(this.cents())));
}
