import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { KpiCard } from '../kpi-card/kpi-card';
import { KpiGlyph, type KpiGlyphName } from '../kpi-card/kpi-glyph';
import {
  INVENTORY_GLYPH_CLASS,
  InventoryCounts,
  InventoryTileState,
} from '../../utils/inventory-board';

interface Counter {
  readonly state: InventoryTileState;
  readonly label: string;
  readonly value: number | null;
  readonly glyph: KpiGlyphName;
  readonly tile: string;
}

/**
 * Os quatro números do inventário no `app-kpi-card` de Anotações: presentes, faltando,
 * avariados e o que falta conferir. O quadradinho do ícone leva a cor do chip do estado.
 * Sem números ainda (carregando), traço — nunca 0.
 */
@Component({
  selector: 'app-inventory-counters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, KpiGlyph],
  host: { class: 'grid grid-cols-2 gap-3', role: 'group', 'aria-label': 'Contadores do inventário' },
  template: `
    @for (c of counters(); track c.state; let i = $index) {
      <div
        app-kpi-card
        [attr.data-counter]="c.state"
        variant="white"
        size="compact"
        [label]="c.label"
        [countTo]="c.value"
        placeholder="dash"
        [anchored]="true"
        [wrapLabel]="true"
        [stagger]="i"
      >
        <span kpiIcon class="inline-grid size-6 shrink-0 place-items-center rounded-lg" [class]="c.tile">
          <app-kpi-glyph [name]="c.glyph" />
        </span>
      </div>
    }
  `,
})
export class InventoryCounters {
  readonly counts = input<InventoryCounts | null>(null);

  protected readonly counters = computed<Counter[]>(() => {
    const c = this.counts();
    const row = (state: InventoryTileState, label: string, value: number | undefined, glyph: KpiGlyphName): Counter => ({
      state,
      label,
      value: value ?? null,
      glyph,
      tile: INVENTORY_GLYPH_CLASS[state],
    });
    return [
      row('PRESENT', 'Presentes', c?.present, 'check'),
      row('MISSING', 'Faltando', c?.missing, 'x'),
      row('DAMAGED', 'Avariados', c?.damaged, 'alert'),
      row('TODO', 'Falta conferir', c?.todo, 'clock'),
    ];
  });
}
