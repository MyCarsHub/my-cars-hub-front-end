import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { KpiCard } from '../kpi-card/kpi-card';
import { KpiGlyph, type KpiGlyphName } from '../kpi-card/kpi-glyph';

interface Counter {
  readonly key: 'open' | 'done' | 'complaints';
  /** O período vai no rótulo, em toda largura: "no mês" não some no celular. */
  readonly label: string;
  readonly value: number | null;
  readonly glyph: KpiGlyphName;
}

/**
 * Os três números do mural no `app-kpi-card` de sempre (o mesmo das outras páginas): pendentes e
 * feitas são do mês do calendário; reclamações abertas, de todas as datas. Um número que ainda
 * não chegou mostra traço, nunca 0.
 */
@Component({
  selector: 'app-notes-counters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, KpiGlyph],
  host: { class: 'grid grid-cols-3 gap-3' },
  template: `
    @for (c of counters(); track c.key) {
      <div
        app-kpi-card
        [attr.data-tile]="c.key"
        variant="white"
        size="compact"
        [label]="c.label"
        [countTo]="c.value"
        placeholder="dash"
        [anchored]="true"
        [wrapLabel]="true"
      >
        <!-- Sem ícone no celular: três cartões por linha, o rótulo precisa da largura toda
             ("Reclamações" partia no meio da palavra ao lado do ícone em 390px). -->
        <span kpiIcon class="hidden sm:inline-flex"><app-kpi-glyph [name]="c.glyph" /></span>
      </div>
    }
  `,
})
export class NotesCounters {
  readonly open = input<number | null>(null);
  readonly done = input<number | null>(null);
  readonly complaints = input<number | null>(null);

  protected readonly counters = computed<Counter[]>(() => [
    { key: 'open', label: 'Pendentes no mês', value: this.open(), glyph: 'clock' },
    { key: 'done', label: 'Feitas no mês', value: this.done(), glyph: 'check' },
    { key: 'complaints', label: 'Reclamações abertas', value: this.complaints(), glyph: 'alert' },
  ]);
}
