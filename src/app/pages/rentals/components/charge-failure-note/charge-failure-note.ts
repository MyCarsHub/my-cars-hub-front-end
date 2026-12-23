import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { Button } from '../../../../components/core/button/button';
import { UiNext } from '../../../../services/ui-next.service';
import { RentalChargeDto } from '../../../../types/rental.types';

/**
 * FIX-0755 / V118: why a charge failed, in the words of the backend, and the button that creates it
 * again. `compact` is the phone's card and the row of the new look: at most three lines, with the
 * whole text in the `title`.
 */
@Component({
  selector: 'app-charge-failure-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, Button],
  host: { class: 'contents' },
  template: `
    @let c = charge();
    @if (c.status === 'FAILED' && c.failureNotice && !readOnly()) {
      @if (next()) {
        <app-alert-banner class="basis-full" variant="warning" data-testid="charge-failure-notice">
          <p>{{ c.failureNotice }}</p>
          @if (canRetry()) {
            <button
              type="button"
              appButton="strong"
              class="mt-3"
              data-testid="charge-regenerate"
              [disabled]="retrying() !== null && retrying() !== c.id"
              [phase]="retrying() === c.id ? 'busy' : 'idle'"
              (click)="retry.emit()"
            >
              Gerar de novo
            </button>
          }
        </app-alert-banner>
      } @else {
        <div
          data-testid="charge-failure-notice"
          class="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-2.5"
          [class]="compact() ? 'basis-full' : 'mt-1 max-w-sm'"
        >
          <p
            class="text-amber-900 dark:text-amber-100 leading-snug"
            [class]="compact() ? 'text-base' : 'text-sm'"
          >
            {{ c.failureNotice }}
          </p>
          @if (canRetry()) {
            <button
              type="button"
              data-testid="charge-regenerate"
              (click)="retry.emit()"
              [disabled]="retrying() !== null"
              class="mt-2 min-h-11 px-4 rounded-xl bg-amber-700 dark:bg-amber-400 text-white dark:text-amber-950 text-sm font-semibold disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              {{ retrying() === c.id ? 'Gerando…' : 'Gerar de novo' }}
            </button>
          }
        </div>
      }
    } @else if (c.status === 'FAILED' && c.failureReason) {
      <p
        data-testid="charge-failure-reason"
        [title]="c.failureReason"
        class="text-rose-700 dark:text-rose-300 leading-snug"
        [class]="compact() ? 'basis-full line-clamp-3 text-base' : 'text-xs mt-1 max-w-xs'"
      >
        {{ c.failureReason }}
      </p>
    }
    @if ((c.reissueCount ?? 0) > 0 && !readOnly()) {
      <p
        data-testid="charge-reissued"
        class="text-fg-subtle text-xs next:text-sm"
        [class]="compact() ? 'basis-full' : 'mt-1'"
      >
        Gerada de novo {{ c.reissueCount === 1 ? '1 vez' : c.reissueCount + ' vezes' }}
      </p>
    }
  `,
})
export class ChargeFailureNote {
  readonly charge = input.required<RentalChargeDto>();
  readonly compact = input(false);
  /** The driver reads the reason and does nothing about it. */
  readonly readOnly = input(false);
  readonly canRetry = input(false);
  /** The charge being created again right now. */
  readonly retrying = input<string | null>(null);

  readonly retry = output<void>();

  protected readonly next = inject(UiNext).on;
}
