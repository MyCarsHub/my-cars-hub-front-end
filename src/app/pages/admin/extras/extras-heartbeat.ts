import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { StatusChip } from '../../../components/core/status-chip/status-chip';
import type { PosterView } from './extras-copy';

/**
 * Card "Envio ao Stripe": o batimento do lançador de extras. Parado mostra o motivo no topo,
 * mesmo com a lista vazia; a cor fica só no chip.
 */
@Component({
  selector: 'app-extras-heartbeat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  template: `
    <section
      class="rounded-2xl bg-surface border border-edge-soft dark:border-transparent"
      aria-labelledby="extras-hb-title"
      data-testid="extras-heartbeat"
    >
      <div class="flex items-center justify-between gap-3 p-4 lg:px-6 lg:py-5">
        <h2 id="extras-hb-title" class="font-display text-base font-semibold text-fg-strong">
          Envio ao Stripe
        </h2>
        <app-status-chip [tone]="view().chip.tone" data-testid="extras-hb-chip">{{
          view().chip.label
        }}</app-status-chip>
      </div>
      <div class="flex flex-col gap-4 px-4 pb-4 lg:gap-5 lg:px-6 lg:pb-6">
        @if (view().alert; as alert) {
          <div class="text-[15px] leading-snug text-fg-strong" data-testid="extras-hb-alert">
            {{ alert.title }}
            <small class="mt-1 block text-[13.5px] text-fg-soft">{{ alert.hint }}</small>
          </div>
        }
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Última execução</p>
            <p class="mt-0.5 text-base font-semibold text-fg" data-testid="extras-hb-last-run">
              {{ view().lastRun }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Resultado</p>
            <p class="mt-0.5 text-base font-semibold text-fg" data-testid="extras-hb-result">
              {{ view().result }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Último sucesso</p>
            <p class="mt-0.5 text-base font-semibold text-fg">{{ view().lastOk }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Intervalo</p>
            <p class="mt-0.5 text-base font-semibold text-fg">{{ view().interval }}</p>
          </div>
        </div>
        @if (view().tally; as tally) {
          <div>
            <p class="mb-1.5 text-xs font-semibold uppercase tracking-wider text-fg-muted">
              Na última execução
            </p>
            <ul class="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-sm text-fg-soft" data-testid="extras-hb-tally">
              @for (item of tally; track item.label) {
                <li><b class="font-semibold tabular-nums text-fg">{{ item.count }}</b> {{ item.label }}</li>
              }
            </ul>
          </div>
        } @else if (view().errorCode; as code) {
          <p class="font-mono text-[12.5px] text-fg-soft [overflow-wrap:anywhere]" data-testid="extras-hb-error">
            {{ code }}
          </p>
        }
      </div>
    </section>
  `,
})
export class ExtrasHeartbeat {
  readonly view = input.required<PosterView>();
}
