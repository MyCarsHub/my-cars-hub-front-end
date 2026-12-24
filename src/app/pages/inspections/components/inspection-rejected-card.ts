import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';

/** A recusa: o motivo, quando foi e o botão de refazer. */
@Component({
  selector: 'app-inspection-rejected-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block' },
  template: `
    <div data-rejected class="rounded-2xl bg-surface border border-rose-200 dark:border-rose-500/30 p-4 sm:p-6 space-y-3">
      <p class="text-base font-semibold text-rose-800 dark:text-rose-200">Esta vistoria foi recusada</p>
      @if (reviewedAt(); as when) {
        <p class="text-xs text-fg-muted">Decidida em {{ when }}</p>
      }

      @if (reason(); as text) {
        <div class="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20 p-3">
          <p class="text-xs font-semibold uppercase tracking-wide text-rose-800 dark:text-rose-200">Motivo</p>
          <p data-rejection-reason class="mt-1 text-sm text-fg whitespace-pre-line break-words">{{ text }}</p>
        </div>
      } @else {
        <p class="text-sm text-fg-soft">
          O motivo da recusa não foi informado. Fale com o dono ou o gerente da empresa
          se precisar entender o que ajustar.
        </p>
      }

      <p class="text-sm text-fg-muted">
        Ao refazer, abrimos uma vistoria nova com todos os ângulos em branco. Esta fica guardada como recusada.
      </p>

      @if (error(); as message) {
        <app-alert-banner variant="error" [message]="message" />
      }

      <button
        type="button"
        data-recapture
        (click)="recapture.emit()"
        [disabled]="busy()"
        class="w-full min-h-14 inline-flex items-center justify-center rounded-xl
               bg-primary-500 text-white text-base font-semibold px-5 py-4
               hover:bg-primary-600 transition-colors focus:outline-none
               focus-visible:ring-2 focus-visible:ring-primary-600 focus-visible:ring-offset-2
               disabled:opacity-60 disabled:cursor-wait"
      >
        {{ busy() ? 'Abrindo nova vistoria…' : 'Refazer vistoria' }}
      </button>
    </div>
  `,
})
export class InspectionRejectedCard {
  readonly reviewedAt = input<string | null>(null);
  readonly reason = input<string | null>(null);
  readonly error = input<string | null>(null);
  readonly busy = input(false);
  readonly recapture = output<void>();
}
