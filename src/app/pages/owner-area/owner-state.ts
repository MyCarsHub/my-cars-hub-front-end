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
          <p class="owner-balance max-w-sm text-[15px] text-fg-body">{{ message() }}</p>
          <button
            type="button"
            (click)="retry.emit()"
            class="owner-press h-11 rounded-full bg-canvas px-5 text-sm font-semibold text-fg
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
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
