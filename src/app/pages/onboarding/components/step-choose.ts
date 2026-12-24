import { ChangeDetectionStrategy, Component, output } from '@angular/core';

/** O que a pessoa escolheu no primeiro acesso. */
export type AccountKindChoice = 'rental' | 'driver';

/**
 * Primeiro acesso (motorista independente, canvas "Motorista independente" v2 de 11/12):
 * "Dono de locadora" ou "Motorista". Os dois cartões são o cartão de ação do `step-welcome`;
 * o aviso do convite é a faixa do `trial-line`. Vem antes do passo 1, por isso o container
 * não mostra a barra de passos aqui. Só aparece com a liberação `INDEPENDENT_DRIVER`.
 */
@Component({
  selector: 'app-step-choose',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="text-xl font-bold text-gray-900 dark:text-fg mb-1 focus:outline-none" tabindex="-1">
      Como você vai usar o MyCarsHub?
    </h2>
    <p class="text-sm text-gray-600 dark:text-fg-muted mb-6">Escolha uma opção para continuar.</p>

    <div class="flex flex-col gap-3">
      @for (option of options; track option.value) {
        <button
          type="button"
          [attr.data-choose]="option.value"
          class="group w-full flex items-center gap-3 p-4 rounded-xl border border-primary-300 dark:border-primary-500/40 bg-surface
                 text-left transition-all min-h-[64px]
                 hover:border-primary-500 hover:shadow-sm
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500
                 focus-visible:ring-offset-2 next:min-h-44 next:flex-wrap next:content-between next:rounded-card next:border-0 next:p-6 next:sm:min-h-64"
          [class]="option.value === 'rental' ? 'next:bg-primary-500 next:text-white' : 'next:bg-brand-blue next:text-on-brand-blue'"
          (click)="choose.emit(option.value)"
        >
          <span
            class="w-10 h-10 shrink-0 rounded-lg bg-primary-50 dark:bg-primary-500/10 text-primary-500 dark:text-primary-400
                   flex items-center justify-center group-hover:bg-primary-100 dark:group-hover:bg-primary-500/15 transition-colors next:bg-black next:text-white"
            aria-hidden="true"
          >
            @if (option.value === 'rental') {
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" /><path d="M9 9h.01" /><path d="M9 13h.01" />
                <path d="M9 17h.01" /><path d="M15 9h.01" /><path d="M15 13h.01" /><path d="M15 17h.01" />
              </svg>
            } @else {
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2" />
                <circle cx="6.5" cy="16.5" r="2.5" /><circle cx="16.5" cy="16.5" r="2.5" />
              </svg>
            }
          </span>
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-semibold text-gray-900 dark:text-fg next:text-2xl next:font-medium next:text-inherit">{{ option.title }}</span> <!-- gate-ok: fe-banned-palette existing line, today's look kept; only next: classes added -->
            <span class="block text-xs text-gray-500 dark:text-fg-subtle next:text-base next:text-inherit">{{ option.sub }}</span> <!-- gate-ok: fe-banned-palette existing line, today's look kept; only next: classes added -->
          </span>
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
            stroke-linejoin="round" aria-hidden="true"
            class="shrink-0 text-gray-400 dark:text-fg-faint group-hover:text-primary-500 dark:group-hover:text-primary-400 transition-colors">
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      }
    </div>

    <p class="mt-4 flex items-center gap-3 rounded-xl bg-gray-50 dark:bg-canvas px-3.5 py-3 text-sm text-gray-700 dark:text-fg-body">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
        aria-hidden="true" class="shrink-0 text-primary-500 dark:text-primary-400">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 7-10 5L2 7" />
      </svg>
      <span>Foi convidado por uma locadora? Abra o link do convite que chegou por e-mail.</span>
    </p>
  `,
})
export class StepChoose {
  readonly choose = output<AccountKindChoice>();

  protected readonly options: readonly { value: AccountKindChoice; title: string; sub: string }[] = [
    { value: 'rental', title: 'Sou dono de locadora', sub: 'Tenho carros e alugo para motoristas.' },
    { value: 'driver', title: 'Sou motorista', sub: 'Dirijo por app com o meu próprio carro.' },
  ];
}
