import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PartnerStats } from '../../../types/admin-partner.types';
import { partnerBrl } from './partner-copy';

/**
 * Os números do link (canvas Parceiros 1 e 5): cadastros, com carro, com aluguel, pagando e a
 * receita recebida das indicadas, numa grade de dois. Separados por espaço, sem linha.
 */
@Component({
  selector: 'app-partner-stats-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <dl class="m-0 grid grid-cols-2 gap-2" data-testid="partner-stats">
      @for (tile of tiles(); track tile.label) {
        <div class="flex min-w-0 flex-col gap-1 rounded-xl bg-surface-muted p-3" [class.col-span-2]="tile.wide">
          <dt class="text-xs text-fg-subtle">{{ tile.label }}</dt>
          <dd class="m-0 text-lg font-bold tabular-nums text-fg" [attr.data-testid]="'stat-' + tile.key">{{ tile.value }}</dd>
        </div>
      }
    </dl>
  `,
})
export class PartnerStatsTiles {
  readonly stats = input.required<PartnerStats>();

  protected readonly tiles = computed(() => {
    const s = this.stats();
    return [
      { key: 'signups', label: 'Cadastros', value: String(s.signups), wide: false },
      { key: 'withVehicle', label: 'Com carro', value: String(s.withVehicle), wide: false },
      { key: 'withRental', label: 'Com aluguel', value: String(s.withRental), wide: false },
      { key: 'paying', label: 'Pagando', value: String(s.paying), wide: false },
      { key: 'revenue', label: 'Receita recebida', value: partnerBrl(s.revenueCents), wide: true },
    ];
  });
}
