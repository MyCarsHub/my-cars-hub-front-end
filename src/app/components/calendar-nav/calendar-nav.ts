import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

const ARROW =
  'press size-11 rounded-xl bg-surface-sunken text-fg-soft hover:text-fg focus:outline-none ' +
  'lg:size-9 lg:rounded-[10px] lg:border lg:border-edge lg:bg-transparent ' +
  'focus-visible:ring-2 focus-visible:ring-primary-400 flex items-center justify-center';
const TODAY =
  'press min-h-11 px-3.5 rounded-xl bg-surface-sunken text-fg-soft text-sm font-medium hover:text-fg ' +
  'lg:min-h-9 lg:px-3 lg:rounded-[10px] lg:border lg:border-edge lg:bg-transparent lg:text-xs lg:font-normal ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
const BARE_ARROW =
  '[&_svg]:size-5.5 press grid size-11 place-items-center rounded-full text-fg focus-visible:outline-2 focus-visible:outline-primary-500';
const BARE_TODAY =
  'press min-h-11 px-1 rounded-field text-sm text-fg focus-visible:outline-2 focus-visible:outline-primary-500';
/** Sobe para a linha do título do cartão; o mês fica logo abaixo dele. */
const BARE_HOST = 'mb-5 h-14 -mt-13';
/** Sem cartão em volta (numa folha), não há título ao lado do qual subir: fica no lugar. */
const BARE_FLAT_HOST = 'mb-3';

/**
 * Cabeçalho de calendário: o mês à esquerda e "‹ Hoje ›" à direita. É o do Calendário
 * financeiro do Dashboard, usado também pelas Anotações (mês e faixa da semana), para que os
 * calendários do app tenham os mesmos botões, alvos de 44px e espaçamento.
 *
 * `inCard` (padrão): dentro de um `app-page-card`, a partir de `sm` sobe para o lado do título
 * do cartão e o mês fica em texto pequeno. Sem cartão, o mês vira o título da faixa.
 *
 * Os botões têm o aperto (`press`, escala ao tocar) dos outros botões do app; no Dashboard
 * isso é novo desde a extração deste cabeçalho.
 */
@Component({
  selector: 'app-calendar-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center justify-between gap-2', '[class]': 'hostClass()' },
  template: `
    <p [class]="labelClass()" aria-live="polite" data-calendar-month>{{ label() }}</p>
    <div class="flex items-center shrink-0" [class]="buttonsClass()">
      <button
        type="button"
        [class]="arrowClass()"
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
        [class]="todayClass()"
        data-calendar-today
        (click)="today.emit()"
      >
        Hoje
      </button>
      <button
        type="button"
        [class]="arrowClass()"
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
  /** Under the title of a card, only the arrows and the word: no box around them (new Dashboard). */
  readonly bare = input(false);
  readonly prevLabel = input('Mês anterior');
  readonly nextLabel = input('Próximo mês');

  readonly prev = output<void>();
  readonly next = output<void>();
  readonly today = output<void>();

  /* Classes por extenso para o Tailwind achar no código. */
  protected readonly arrowClass = computed(() => (this.bare() ? BARE_ARROW : ARROW));
  protected readonly todayClass = computed(() => (!this.bare() ? TODAY : this.inCard() ? BARE_TODAY : BARE_TODAY + ' min-w-11'));
  protected readonly buttonsClass = computed(() =>
    !this.bare() ? 'gap-1.5' : this.inCard() ? 'self-start -mr-2' : '-mr-2',
  );
  protected readonly hostClass = computed(() => (this.bare() ? (this.inCard() ? BARE_HOST : BARE_FLAT_HOST) : this.inCard() ? 'mb-4 sm:h-12 sm:-mt-[3.25rem]' : 'mb-3'));
  protected readonly labelClass = computed(() =>
    this.bare() ? (this.inCard() ? 'text-sm/5 text-fg-muted self-end min-w-0 truncate' : 'text-base text-fg min-w-0 truncate') : this.inCard()
      ? 'text-xs text-fg-muted sm:self-end min-w-0 truncate'
      : 'text-[17px] font-semibold text-fg min-w-0 truncate [text-wrap:balance]',
  );
}
