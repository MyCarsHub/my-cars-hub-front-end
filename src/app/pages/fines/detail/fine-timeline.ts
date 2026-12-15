import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FineTimelineStep } from './fine-detail-model';

/**
 * Histórico da multa (canvas MultRedDetalhe): linha do tempo vertical pela situação. Passo
 * feito em verde, o atual em laranja, os próximos apagados. Os nós entram em sequência (só
 * transform/opacity); com "reduzir movimento", aparecem parados.
 */
@Component({
  selector: 'app-fine-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, StatusChip, RouterLink],
  host: { class: 'block' },
  styles: `
    .rail::before {
      content: '';
      position: absolute;
      left: 9px;
      top: 18px;
      bottom: -2px;
      width: 2px;
      border-radius: 2px;
      background: var(--color-edge-strong);
      transform-origin: top;
      animation: ft-rail 300ms ease-out both;
      animation-delay: calc(320ms + var(--i, 0) * 140ms);
    }
    .node { animation: ft-node 360ms cubic-bezier(0.34, 1.56, 0.64, 1) both; animation-delay: calc(240ms + var(--i, 0) * 140ms); }
    .txt { animation: ft-up 260ms ease-out both; animation-delay: calc(280ms + var(--i, 0) * 140ms); }
    @keyframes ft-node { from { opacity: 0; transform: scale(0.3); } to { opacity: 1; transform: none; } }
    @keyframes ft-up { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes ft-rail { from { transform: scaleY(0); } to { transform: none; } }
    @media (prefers-reduced-motion: reduce) {
      .rail::before, .node, .txt { animation: none; }
    }
  `,
  template: `
    <app-page-card title="Histórico">
      <ol class="px-4 pb-4 flex flex-col" data-fine-timeline>
        @for (step of steps(); track step.key; let i = $index; let last = $last) {
          <li
            class="relative grid grid-cols-[20px_minmax(0,1fr)_auto] gap-x-3.5 items-start"
            [class.rail]="!last"
            [class.pb-5]="!last"
            [style.--i]="i"
            [attr.data-step]="step.key"
            [attr.data-state]="step.state"
            [attr.aria-current]="step.state === 'current' ? 'step' : null"
          >
            <span class="node mt-1 ml-1 size-3 rounded-full" [class]="nodeClass(step.state)" aria-hidden="true"></span>
            <div class="txt min-w-0">
              @if (step.when) {
                <p class="text-xs text-fg-subtle tabular-nums">{{ step.when }}</p>
              }
              <p class="mt-0.5 text-[15px] font-semibold" [class]="step.state === 'future' ? 'text-fg-subtle' : 'text-fg'">
                {{ step.label }}
                <span class="sr-only">{{ stateLabel(step.state) }}</span>
              </p>
              @if (step.detail) {
                <p class="mt-0.5 text-[13px] tabular-nums" [class]="step.state === 'future' ? 'text-fg-subtle' : 'text-fg-muted'">
                  {{ step.detail }}
                </p>
              }
              @if (step.chargeId; as chargeId) {
                <div class="mt-1 flex flex-wrap gap-x-4">
                  <a
                    data-link="driver-charge"
                    [routerLink]="['/ajustes', chargeId]"
                    class="inline-flex min-h-11 items-center text-[13px] font-semibold text-fg hover:underline underline-offset-4
                           rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  >Ver cobrança</a>
                  @if (step.pixUrl; as pix) {
                    <a
                      data-link="driver-charge-pix"
                      [href]="pix"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex min-h-11 items-center text-[13px] font-semibold text-fg hover:underline underline-offset-4
                             rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    >Pix da cobrança<span class="sr-only"> (nova aba)</span></a>
                  }
                </div>
              }
            </div>
            @if (step.chip; as chip) {
              <app-status-chip class="txt mt-0.5" size="sm" [tone]="chip.tone" data-charge-status>{{ chip.label }}</app-status-chip>
            }
          </li>
        }
      </ol>
    </app-page-card>
  `,
})
export class FineTimeline {
  readonly steps = input.required<readonly FineTimelineStep[]>();

  protected nodeClass(state: FineTimelineStep['state']): string {
    if (state === 'done') return 'bg-emerald-300';
    if (state === 'current') return 'bg-primary-500 ring-4 ring-primary-500/20';
    return 'bg-canvas ring-2 ring-inset ring-fg-faint';
  }

  protected stateLabel(state: FineTimelineStep['state']): string {
    if (state === 'done') return '(feito)';
    if (state === 'current') return '(agora)';
    return '(próximo)';
  }
}
