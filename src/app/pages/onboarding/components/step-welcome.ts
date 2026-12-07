import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { OnboardingTrialLine } from './trial-line';

/** Where the welcome screen sends the person once the account exists. */
export type WelcomeDestination = 'vehicle' | 'dashboard';

/**
 * Bem-vindo, já no Passo 2 de 4 (canvas "Onboarding: passos unificados (07/12)",
 * OnbUnBemVindo). The account was created by "Criar conta" on the screen before, so there is
 * no "Voltar" here and no call to the backend: both actions only navigate.
 *
 * Verde de sucesso: `success-50/100` só como preenchimento e `success-700` no ícone
 * (contraste — nunca `success-500` atrás/na frente de texto).
 */
@Component({
  selector: 'app-step-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OnboardingTrialLine],
  template: `
    <div class="py-2">
      <div class="flex flex-col items-center text-center mb-7">
        <div
          class="w-14 h-14 rounded-full bg-success-50 dark:bg-success-500/10 border border-success-100 dark:border-success-500/20 flex items-center justify-center mb-4"
          aria-hidden="true"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"
            stroke-linejoin="round" class="text-success-700 dark:text-emerald-300">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>

        <h2 class="text-2xl font-bold text-gray-900 dark:text-fg mb-2 focus:outline-none" tabindex="-1">
          Sua conta está pronta
        </h2>
        <p class="text-sm text-gray-600 dark:text-fg-muted leading-relaxed max-w-[38ch]">
          Passo 1 de 4 feito. Agora é o passo 2: cadastrar o primeiro carro da sua frota.
        </p>
      </div>

      <app-onboarding-trial-line class="mb-3" [until]="trialUntil()" [vehicles]="trialVehicles()" />

      <button
        type="button"
        class="group w-full flex items-center gap-3 p-4 rounded-xl border border-primary-300 dark:border-primary-500/40 bg-surface
               text-left transition-all min-h-[64px]
               hover:border-primary-500 hover:shadow-sm
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500
               focus-visible:ring-offset-2"
        (click)="choose.emit('vehicle')"
      >
        <span
          class="w-10 h-10 shrink-0 rounded-lg bg-primary-50 dark:bg-primary-500/10 text-primary-500 dark:text-primary-400
                 flex items-center justify-center group-hover:bg-primary-100 dark:group-hover:bg-primary-500/15 transition-colors"
          aria-hidden="true"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
            stroke-linejoin="round">
            <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2" />
            <circle cx="6.5" cy="16.5" r="2.5" />
            <circle cx="16.5" cy="16.5" r="2.5" />
          </svg>
        </span>
        <span class="flex-1 min-w-0">
          <span class="block text-sm font-semibold text-gray-900 dark:text-fg">
            Cadastrar o 1º carro
          </span>
          <span class="block text-xs text-gray-500 dark:text-fg-subtle">
            Só a placa e o básico. O resto fica para depois.
          </span>
        </span>
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true"
          class="shrink-0 text-gray-400 dark:text-fg-faint group-hover:text-primary-500 dark:group-hover:text-primary-400 transition-colors">
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      </button>

      <div class="mt-4 text-center">
        <button
          type="button"
          class="min-h-11 px-3 py-2 text-sm font-medium text-gray-500 dark:text-fg-subtle rounded-lg
                 hover:text-gray-800 dark:hover:text-fg-body hover:bg-gray-100 dark:hover:bg-surface-sunken transition-colors
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 dark:focus-visible:ring-neutral-500"
          (click)="choose.emit('dashboard')"
        >
          Pular por enquanto
        </button>
      </div>
    </div>
  `,
})
export class StepWelcome {
  /** "21/12". */
  readonly trialUntil = input.required<string>();
  readonly trialVehicles = input.required<number>();
  readonly choose = output<WelcomeDestination>();
}
