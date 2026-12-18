import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Os três estados que não são "dados na tela", com o mesmo desenho em todas as abas:
 * carregando (esqueleto com o formato da lista, sem pular layout), vazio (frase curta do que vai
 * aparecer aqui) e erro (o que houve e um toque para tentar de novo).
 */
@Component({
  selector: 'app-owner-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @switch (kind()) {
      @case ('loading') {
        <div class="flex flex-col gap-3" aria-busy="true" aria-live="polite" data-owner-loading>
          <span class="sr-only">Carregando…</span>
          @for (row of rows; track row) {
            <div class="owner-skeleton h-[76px] rounded-2xl" aria-hidden="true"></div>
          }
        </div>
      }
      @case ('error') {
        <div
          role="alert"
          class="owner-rise flex flex-col items-center gap-4 rounded-3xl bg-surface px-6 py-10 text-center"
          data-owner-error
        >
          <span
            class="flex size-12 items-center justify-center rounded-2xl bg-primary-500/15
                   text-primary-700 dark:text-primary-400"
            aria-hidden="true"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            </svg>
          </span>
          <p class="owner-balance max-w-sm text-[15px] text-fg-body">{{ message() }}</p>
          <button
            type="button"
            (click)="retry.emit()"
            class="owner-press h-12 rounded-full bg-primary-500 px-6 text-[15px] font-semibold text-white
                   hover:bg-primary-600 focus-visible:outline-none focus-visible:ring-2
                   focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Tentar de novo
          </button>
        </div>
      }
      @case ('empty') {
        <div
          class="owner-rise flex flex-col items-center gap-2 rounded-3xl bg-surface px-6 py-12 text-center"
          data-owner-empty
        >
          <span
            class="mb-2 flex size-12 items-center justify-center rounded-2xl bg-canvas text-fg-subtle"
            aria-hidden="true"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 7h16M4 12h10M4 17h6" />
            </svg>
          </span>
          <p class="text-base font-semibold text-fg">{{ title() }}</p>
          <p class="owner-balance max-w-sm text-sm text-fg-subtle">{{ message() }}</p>
        </div>
      }
    }
  `,
})
export class OwnerState {
  readonly kind = input.required<'loading' | 'error' | 'empty'>();
  readonly title = input('');
  readonly message = input('');
  readonly retry = output<void>();

  protected readonly rows = [0, 1, 2];
}
