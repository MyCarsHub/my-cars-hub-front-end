import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Cabeçalho de calendário: o mês à esquerda e "‹ Hoje ›" à direita. É o do Calendário
 * financeiro do Dashboard, usado também pelas Anotações (mês e faixa da semana), para que os
 * calendários do app tenham os mesmos botões, alvos de 44px e espaçamento.
 *
 * `inCard` (padrão): dentro de um `app-page-card`, a partir de `sm` sobe para o lado do título
 * do cartão e o mês fica em texto pequeno. Sem cartão, o mês vira o título da faixa. Com
 * `heading`, o cartão é do próprio calendário: o título em cima e o mês embaixo, em pequeno.
 */
@Component({
  selector: 'app-calendar-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center justify-between gap-2', '[class]': 'hostClass()' },
  template: `
    @if (heading(); as h) {
      <div class="min-w-0 flex flex-col gap-0.5">
        <h2 class="font-display text-base font-semibold text-fg">{{ h }}</h2>
        <p class="text-xs text-fg-muted truncate" aria-live="polite" data-calendar-month>{{ label() }}</p>
      </div>
    } @else {
      <p [class]="labelClass()" aria-live="polite" data-calendar-month>{{ label() }}</p>
    }
    <div class="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        class="press size-11 rounded-xl bg-surface-sunken text-fg-soft hover:text-fg focus:outline-none
               lg:size-9 lg:rounded-[10px] lg:border lg:border-edge lg:bg-transparent
               focus-visible:ring-2 focus-visible:ring-primary-400 flex items-center justify-center"
        [attr.aria-label]="prevLabel()"
        (click)="prev.emit()"
      >
        <svg class="lg:size-3.5" width="16" height="16" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>
      <button
        type="button"
        class="press min-h-11 px-3.5 rounded-xl bg-surface-sunken text-fg-soft text-sm font-medium hover:text-fg
               lg:min-h-9 lg:px-3 lg:rounded-[10px] lg:border lg:border-edge lg:bg-transparent lg:text-xs lg:font-normal
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        data-calendar-today
        (click)="today.emit()"
      >
        Hoje
      </button>
      <button
        type="button"
        class="press size-11 rounded-xl bg-surface-sunken text-fg-soft hover:text-fg focus:outline-none
               lg:size-9 lg:rounded-[10px] lg:border lg:border-edge lg:bg-transparent
               focus-visible:ring-2 focus-visible:ring-primary-400 flex items-center justify-center"
        [attr.aria-label]="nextLabel()"
        (click)="next.emit()"
      >
        <svg class="lg:size-3.5" width="16" height="16" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  `,
})
export class CalendarNav {
  /** "Dezembro de 2026". */
  readonly label = input.required<string>();
  readonly inCard = input(true);
  /** Título do próprio calendário ("Calendário"); com ele, o mês desce para a linha de baixo. */
  readonly heading = input<string | null>(null);
  readonly prevLabel = input('Mês anterior');
  readonly nextLabel = input('Próximo mês');

  readonly prev = output<void>();
  readonly next = output<void>();
  readonly today = output<void>();

  /* Classes por extenso para o Tailwind achar no código. */
  protected readonly hostClass = computed(() =>
    this.heading() ? '' : this.inCard() ? 'mb-4 sm:h-12 sm:-mt-[3.25rem]' : 'mb-3',
  );
  protected readonly labelClass = computed(() =>
    this.inCard()
      ? 'text-xs text-fg-muted sm:self-end min-w-0 truncate'
      : 'text-[17px] font-semibold text-fg min-w-0 truncate [text-wrap:balance]',
  );
}
