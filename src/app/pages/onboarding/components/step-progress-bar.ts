import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { JOURNEY_STEPS, JOURNEY_TOTAL } from '../onboarding.types';

/**
 * The 4-part bar of the path ("Passo X de 4"), with the current step's name on the left.
 * Canvas "Onboarding: passos unificados (07/12)", OnbUnConta and OnbUnBemVindo.
 */
@Component({
  selector: 'app-onboarding-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex items-center gap-1.5 mb-5"
      role="progressbar"
      [attr.aria-valuenow]="currentStep()"
      aria-valuemin="1"
      [attr.aria-valuemax]="total"
      [attr.aria-label]="label()"
    >
      @for (n of steps; track n) {
        <div
          class="h-1.5 flex-1 rounded-full transition-colors duration-500 ease-out"
          [class]="n <= currentStep() ? 'bg-primary-500' : 'bg-gray-200 dark:bg-canvas'"
        ></div>
      }
    </div>

    <div class="flex items-center justify-between gap-3">
      <span class="text-sm font-semibold text-gray-800 dark:text-fg-body">{{ title() }}</span>
      <span class="text-xs font-medium text-gray-500 dark:text-fg-subtle tabular-nums">{{ label() }}</span>
    </div>
  `,
})
export class OnboardingProgressBar {
  /** 1-based position in the path. */
  readonly currentStep = input.required<number>();

  protected readonly total = JOURNEY_TOTAL;
  protected readonly steps = Array.from({ length: JOURNEY_TOTAL }, (_, i) => i + 1);

  protected readonly title = computed(() => JOURNEY_STEPS[this.currentStep() - 1] ?? JOURNEY_STEPS[0]);
  protected readonly label = computed(() => `Passo ${this.currentStep()} de ${JOURNEY_TOTAL}`);
}
