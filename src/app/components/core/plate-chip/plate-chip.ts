import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatPlate } from '../../../utils/display-format';
import { StatusChip } from '../status-chip/status-chip';

/**
 * A placa como chip, no padrão do `app-status-chip` em tom neutro, mas com o texto em tinta
 * cheia: é um dado, não uma situação. Mercosul (`ABC1D23`) e antiga (`ABC1234`) saem com
 * hífen depois das três letras, em maiúsculas, com espaçamento e números tabulares, que é
 * como se lê uma placa. Sem placa, um traço.
 */
@Component({
  selector: 'app-plate-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  host: { class: 'inline-flex flex-none' },
  template: `
    <app-status-chip
      [size]="size()"
      [colorClass]="colorClass"
      [attr.aria-label]="ariaLabel()"
      role="img"
    >
      <span class="tracking-[0.08em] tabular-nums" aria-hidden="true">{{ text() }}</span>
    </app-status-chip>
  `,
})
export class PlateChip {
  readonly plate = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'md'>('md');

  protected readonly colorClass = 'bg-surface-sunken dark:bg-surface-strong text-fg';
  protected readonly text = computed(() => formatPlate(this.plate()?.trim()));
  protected readonly ariaLabel = computed(() => {
    const plate = (this.plate() ?? '').trim();
    return plate ? `Placa ${this.text()}` : 'Placa não informada';
  });
}
