import { ChangeDetectionStrategy, Component, output } from '@angular/core';

/**
 * Motorista independente, passo 2 de 2: a conta existe (canvas "Motorista independente" v2 de
 * 11/12). Mesmo cartão de sucesso do `step-welcome` da locadora; a ação leva ao painel do
 * motorista (`/meu-painel`), que é a casa do papel DRIVER.
 */
@Component({
  selector: 'app-step-driver-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
          Seus dados e a sua CNH estão guardados. Em breve você cadastra o seu carro aqui também.
        </p>
      </div>

      <button
        type="button"
        data-driver-done
        class="w-full flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-lg text-sm font-semibold
               text-white bg-primary-500 hover:bg-primary-600 shadow-sm transition-colors
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
        (click)="done.emit()"
      >
        Ir para o meu painel
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      </button>
    </div>
  `,
})
export class StepDriverDone {
  readonly done = output<void>();
}
