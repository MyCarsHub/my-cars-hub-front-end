import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChildren,
} from '@angular/core';
import { UiNext } from '../../services/ui-next.service';
import { EdgeFade } from '../core/edge-fade/edge-fade';
import {
  CHOICE_FILL,
  CHOICE_GROUP,
  CHOICE_SCROLL,
  SelectionMarker,
  choiceOption,
} from '../core/selection-marker/selection-marker';
import { RovingChoice } from '../roving-focus/roving-focus';

/** Uma opção do grupo de chips. `value` é o que sai no `selectionChange`. */
export interface FilterChipOption<T> {
  readonly value: T;
  readonly label: string;
  /**
   * Opcional: quantos registros a opção tem ("Ativos 12"), como as abas com contagem do
   * `app-pill-tabs`. Ausente/`null` = só o rótulo, como sempre foi.
   */
  readonly count?: number | null;
  /** Rótulo curto, só abaixo de `sm`; o leitor de tela continua ouvindo o `label`. */
  readonly shortLabel?: string;
  readonly testId?: string;
}

/** Classe canônica do chip de filtro — fonte única para dashboard/relatórios/alertas. */
const CHIP_BASE =
  'min-h-[44px] px-4 py-2 rounded-full text-sm font-medium border transition-colors ' +
  'outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2';
const CHIP_ACTIVE = 'bg-primary-500 text-white border-primary-500';
/** Tokens do tema (`fg-soft`/`edge` já trocam no escuro): nada de `gray-*` cru. */
const CHIP_INACTIVE = 'bg-surface text-fg-soft border-edge hover:bg-canvas';
const COUNT_ACTIVE = 'text-xs tabular-nums text-white/85';
const COUNT_INACTIVE = 'text-xs tabular-nums text-fg-subtle';

const GROUP_WRAP = 'flex flex-wrap gap-2';
/** Mobile: carrossel com snap; ≥lg volta a quebrar linha como os demais. */
const GROUP_SCROLL =
  'flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1 -mx-1 px-1 lg:overflow-visible lg:flex-wrap';

/**
 * Visual novo. A fileira é só texto com o marcador por baixo; o respiro de 4px é do contorno do
 * foco, que a fileira que rola cortaria. Quebrando linha (folha, formulário) as opções paradas têm
 * fundo: soltas em duas linhas, texto puro não parece botão. A borda que esconde opções se apaga
 * aos poucos (`appEdgeFade`), e a opção focada pelo teclado para antes dela (`scroll-px`).
 */
const NEXT_WRAP = `${CHOICE_GROUP} flex flex-wrap gap-2`;
const NEXT_SCROLL = `${CHOICE_GROUP} flex gap-1 p-1 -m-1 scroll-px-10 ${CHOICE_SCROLL} lg:overflow-visible lg:flex-wrap`;
/** Do tamanho do rótulo e a um espaço dele: o respiro entre ícone e texto da opção não vale aqui. */
const NEXT_COUNT = 'tabular-nums -ml-0.5';

/**
 * Grupo de chips de filtro mutuamente exclusivo.
 *
 * Semântica: `role="radiogroup"` + `role="radio"` + `aria-checked`, com roving
 * tabindex e navegação por setas/Home/End. Os três consumidores trocam o
 * CONTEÚDO exibido sem existir `tabpanel` algum, e a seleção é sempre única —
 * por isso `radiogroup` e não `tablist` nem `aria-pressed`.
 *
 * Variante "a seleção NÃO acompanha o foco": setas/Home/End movem só o foco e
 * Enter/Espaço confirmam. É a mesma variante que o APG descreve para radio
 * group dentro de toolbar ("the button that is checked does not change") e que
 * a prática de teclado recomenda quando selecionar dispara requisição de rede —
 * aqui cada seleção dispara `reload()`/`load()` nos consumidores.
 */
@Component({
  selector: 'app-filter-chip-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EdgeFade, SelectionMarker],
  styles: `
    [data-more='end'] {
      mask-image: linear-gradient(to left, transparent, black 2.5rem);
    }
    [data-more='start'] {
      mask-image: linear-gradient(to right, transparent, black 2.5rem);
    }
    [data-more='both'] {
      mask-image: linear-gradient(
        to right,
        transparent,
        black 2.5rem calc(100% - 2.5rem),
        transparent
      );
    }
  `,
  template: `
    <div
      role="radiogroup"
      [appEdgeFade]="next() && scrollable() ? options() : null"
      [class]="containerClass()"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-labelledby]="ariaLabelledby()"
      (keydown)="keyboard.onKeydown($event)"
      (focusin)="keyboard.onFocusIn($event)"
      (focusout)="keyboard.onFocusOut($event)"
    >
      @if (next()) {
        <span [appSelectionMarker]="value()" [among]="options()"></span>
      }
      @for (option of options(); track option.value; let i = $index) {
        <button
          #chip
          type="button"
          role="radio"
          [attr.aria-checked]="option.value === value()"
          [attr.tabindex]="i === keyboard.index() ? 0 : -1"
          [attr.aria-label]="spokenLabel(option)"
          [attr.data-testid]="option.testId ?? null"
          [class]="chipClass(option.value)"
          (click)="select(option.value)"
        >
          @if (option.shortLabel) {<span class="sm:hidden">{{ option.shortLabel }}</span
            ><span class="hidden sm:inline">{{ option.label }}</span>
          } @else {<ng-container>{{ option.label }}</ng-container>}@if (option.count !== undefined && option.count !== null) {&ngsp;<span
              data-chip-count
              [class]="countClass(option.value)"
              >{{ option.count }}</span
            >}
        </button>
      }
    </div>
  `,
})
export class FilterChipGroup<T> {
  readonly options = input.required<readonly FilterChipOption<T>[]>();
  /** Valor selecionado. Um valor fora da lista deixa o grupo sem chip marcado. */
  readonly value = input.required<T>();
  readonly ariaLabel = input<string | null>(null);
  /** Alternativa ao `ariaLabel` quando já existe um rótulo visível na página. */
  readonly ariaLabelledby = input<string | null>(null);
  /** Carrossel horizontal no mobile — usado onde a lista de chips é longa. */
  readonly scrollable = input(false);

  readonly selectionChange = output<T>();

  protected readonly next = inject(UiNext).on;
  private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>('chip');

  protected readonly containerClass = computed(() => {
    if (this.next()) return this.scrollable() ? NEXT_SCROLL : NEXT_WRAP;
    return this.scrollable() ? GROUP_SCROLL : GROUP_WRAP;
  });

  /**
   * O Tab entra no chip marcado (ou no primeiro, sem seleção válida); dentro do grupo ele segue o
   * chip focado, e ao sair volta para o marcado, como manda o APG.
   */
  protected readonly keyboard = new RovingChoice<T>({
    options: this.options,
    value: this.value,
    items: this.chips,
    choose: (value) => this.select(value),
  });

  protected chipClass(optionValue: T): string {
    const chosen = optionValue === this.value();
    if (this.next()) {
      const still = chosen || this.scrollable() ? '' : ` ${CHOICE_FILL}`;
      return `${choiceOption(chosen)} px-4 text-sm${still}`;
    }
    const snap = this.scrollable() ? ' snap-start shrink-0' : '';
    return `${CHIP_BASE} ${chosen ? CHIP_ACTIVE : CHIP_INACTIVE}${snap}`;
  }

  protected countClass(optionValue: T): string {
    if (this.next()) return NEXT_COUNT;
    return optionValue === this.value() ? COUNT_ACTIVE : COUNT_INACTIVE;
  }

  /** Só com rótulo curto: nos outros o próprio texto já é o nome. */
  protected spokenLabel(option: FilterChipOption<T>): string | null {
    if (!option.shortLabel) return null;
    return option.count == null ? option.label : `${option.label}, ${option.count}`;
  }

  protected select(optionValue: T): void {
    this.selectionChange.emit(optionValue);
  }
}
