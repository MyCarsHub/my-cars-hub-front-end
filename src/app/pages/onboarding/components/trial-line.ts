import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * "Teste grátis até 21/12, com até 3 veículos." — the trial said before the person sees
 * the product (canvas "Onboarding: passos unificados (07/12)", OnbUnConta and OnbUnBemVindo).
 * The numbers come from the caller; this only draws them.
 */
@Component({
  selector: 'app-onboarding-trial-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <p
      class="flex items-center gap-3 rounded-xl bg-gray-50 dark:bg-canvas px-3.5 py-3 text-sm text-gray-800 dark:text-fg-body"
      data-trial-line
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        class="shrink-0 text-primary-600 dark:text-primary-400"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
      <span>
        Teste grátis até <b class="font-semibold text-gray-900 dark:text-fg">{{ until() }}</b>, com
        até <b class="font-semibold text-gray-900 dark:text-fg">{{ vehicles() }} veículos</b>.
      </span>
    </p>
  `,
})
export class OnboardingTrialLine {
  /** "21/12". */
  readonly until = input.required<string>();
  readonly vehicles = input.required<number>();
}
