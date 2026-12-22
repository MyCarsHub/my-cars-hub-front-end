import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Button } from '../button/button';
import { CountBadge } from '../count-badge/count-badge';
import { Icon } from '../icon/icon';
import { CHOICE_FILL } from '../selection-marker/selection-marker';

const BUTTON =
  'relative shrink-0 inline-flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-full text-sm ' +
  'font-medium border border-edge bg-surface text-fg-soft hover:bg-surface-muted ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
/** Um círculo de 48 só com o ícone; a contagem entra na pílula, sem sair pela borda. */
const NEXT_BUTTON =
  `shrink-0 inline-flex items-center justify-center gap-2 min-w-12 min-h-12 px-3.5 rounded-full ` +
  `${CHOICE_FILL} text-sm font-medium text-fg cursor-pointer transition-transform ` +
  'duration-tap ease-ios active:scale-95 motion-reduce:transition-none ' +
  'motion-reduce:active:scale-100 focus:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-primary-400';

/**
 * Botão redondo "Filtros" ao lado dos chips de status (padrão da lista de Aluguéis). No
 * celular só o ícone; o número mostra quantos filtros do sheet estão valendo.
 */
@Component({
  selector: 'app-filter-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CountBadge, Icon],
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      [attr.aria-label]="ariaLabel()"
      [class]="next() ? nextButton : button"
      (click)="pressed.emit()"
    >
      @if (next()) {
        <app-icon name="filter" />
      } @else {
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true">
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
      }
      <span class="hidden sm:inline">Filtros</span>
      @if (count() > 0) {
        @if (next()) {
          <app-count-badge data-filter-count aria-hidden="true" [count]="count()" />
        } @else {
          <span
            data-filter-count
            class="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-primary-500
                   text-white text-xs font-bold leading-none flex items-center justify-center"
            aria-hidden="true"
          >
            {{ count() }}
          </span>
        }
      }
    </button>
  `,
})
export class FilterButton {
  /** Filtros do sheet que estão valendo (os chips de fora não contam). */
  readonly count = input(0);
  readonly pressed = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly button = BUTTON;
  protected readonly nextButton = NEXT_BUTTON;

  protected readonly ariaLabel = computed(() => {
    const n = this.count();
    return n > 0 ? `Abrir filtros, ${n} ativo${n > 1 ? 's' : ''}` : 'Abrir filtros';
  });
}

/**
 * Folha "Filtros" das listas: o conteúdo entra por projeção, o rodapé é sempre
 * "Limpar filtros" e "Aplicar". Quem usa guarda os valores em rascunho e só recarrega no
 * `applied`, como em Aluguéis. Folha no celular, diálogo no desktop (`app-bottom-sheet`).
 *
 * Quem usa controla a existência com `@if` e troca o sinal no `closed`, que chega depois
 * da animação de saída — também depois de "Aplicar".
 */
@Component({
  selector: 'app-filter-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button],
  template: `
    <app-bottom-sheet #sheet title="Filtros" [subtitle]="subtitle()" (closed)="closed.emit()">
      <div class="space-y-5 pb-1">
        <ng-content />
      </div>
      <div sheetFooter class="flex items-center justify-between gap-2 pt-2">
        @if (next()) {
          <button type="button" appButton="neutral" data-filter-clear (click)="cleared.emit()">
            Limpar
          </button>
          <button type="button" appButton data-filter-apply class="grow" (click)="apply()">
            {{ applyLabel() }}
          </button>
        } @else {
          <button
            type="button"
            data-filter-clear
            class="min-h-[44px] px-4 py-2 rounded-xl border border-edge text-sm font-medium
                   text-fg-soft hover:bg-surface-muted
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            (click)="cleared.emit()"
          >
            Limpar filtros
          </button>
          <button
            type="button"
            data-filter-apply
            class="min-h-[44px] px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white
                   text-sm font-semibold
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            (click)="apply()"
          >
            {{ applyLabel() }}
          </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FilterSheet {
  readonly subtitle = input<string | null>(null);
  /** O botão principal pode dizer o que vem: "Ver 12 cobranças". */
  readonly applyLabel = input('Aplicar');
  /** "Limpar filtros": quem usa zera o rascunho; a lista só muda no Aplicar. */
  readonly cleared = output<void>();
  readonly applied = output<void>();
  readonly closed = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly sheet = viewChild.required<BottomSheet>('sheet');

  protected apply(): void {
    this.applied.emit();
    this.sheet().requestClose(true);
  }
}
