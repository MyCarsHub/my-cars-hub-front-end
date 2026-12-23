import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { UiNext } from '../../../services/ui-next.service';

/**
 * Quantos carros estão sem RENAVAM ou UF, e o recorte "Ver só esses" (Detran passo 1). Hoje é o
 * aviso tingido do canvas de 03/12; no visual novo, uma linha entre as abas e a lista.
 */
@Component({
  selector: 'app-vehicles-pending',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    @if (next()) {
      <button
        type="button"
        data-detran-only-toggle
        class="flex w-full items-center gap-3.5 min-h-14 rounded-card bg-surface px-4 py-2.5 text-left cursor-pointer
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        [attr.aria-pressed]="only()"
        (click)="toggled.emit()"
      >
        <app-icon name="alert" class="w-8 shrink-0 justify-center text-fg" />
        <span class="min-w-0 grow">
          <span class="block text-base font-semibold text-fg">{{ nextTitle() }}</span>
          @if (only()) {
            <span class="block text-sm font-semibold text-fg">{{ action() }}</span>
          } @else {
            <span class="block text-sm text-fg-muted">Complete para alugar e buscar multas</span>
          }
        </span>
        @if (!only()) {
          <span class="sr-only">{{ action() }}</span>
          <app-icon name="chevron-right" class="shrink-0 text-fg-muted" />
        }
      </button>
    } @else {
      <!-- Fundo tingido sem borda e o ícone (i): não é o app-alert-banner. -->
      <div
        data-detran-banner
        role="status"
        class="flex items-start gap-3 rounded-[14px] px-4 py-3.5 text-sm leading-snug
               bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200"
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
          class="shrink-0"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 16v-4M12 8h.01" />
        </svg>
        <div class="flex flex-col gap-0.5 flex-1 min-w-0">
          <span>
            <b class="font-bold">{{ title() }}:</b>
            complete para ligar a consulta de multas, IPVA e licenciamento no Detran.
          </span>
          <button
            type="button"
            data-detran-only-toggle
            (click)="toggled.emit()"
            [attr.aria-pressed]="only()"
            class="self-start min-h-11 -mt-1 -mb-3 px-0.5 font-bold underline underline-offset-2 rounded-sm
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {{ action() }}
          </button>
        </div>
      </div>
    }
  `,
})
export class VehiclesPending {
  readonly count = input.required<number>();
  /** O recorte está ligado. */
  readonly only = input(false);
  readonly toggled = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly title = computed(() => {
    const n = this.count();
    return n === 1 ? '1 carro sem RENAVAM ou UF' : `${n} carros sem RENAVAM ou UF`;
  });
  protected readonly nextTitle = computed(() => {
    const n = this.count();
    return n === 1 ? '1 carro com dados pendentes' : `${n} carros com dados pendentes`;
  });
  protected readonly action = computed(() => (this.only() ? 'Mostrar todos' : 'Ver só esses'));
}
