import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';

/**
 * Quantos carros estão sem RENAVAM ou UF, e o recorte "Ver só esses" (Detran passo 1): uma linha
 * entre as abas e a lista.
 */
@Component({
  selector: 'app-vehicles-pending',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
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
  `,
})
export class VehiclesPending {
  readonly count = input.required<number>();
  /** O recorte está ligado. */
  readonly only = input(false);
  readonly toggled = output<void>();

  protected readonly nextTitle = computed(() => {
    const n = this.count();
    return n === 1 ? '1 carro com dados pendentes' : `${n} carros com dados pendentes`;
  });
  protected readonly action = computed(() => (this.only() ? 'Mostrar todos' : 'Ver só esses'));
}
