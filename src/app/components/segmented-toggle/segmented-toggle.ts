import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  viewChildren,
} from '@angular/core';
import { UiNext } from '../../services/ui-next.service';
import {
  CHOICE_FILL_OVER,
  CHOICE_GROUP,
  CHOICE_SCROLL,
  SelectionMarker,
  choiceOption,
} from '../core/selection-marker/selection-marker';
import { RovingChoice } from '../roving-focus/roving-focus';

/**
 * Uma opção do toggle. Além do `label`, cada opção carrega o SEU acento visual
 * (gradiente + sombra do estado ativo) e um badge opcional — nada disso é
 * hard-coded aqui, quem usa é que informa.
 */
export interface SegmentedToggleOption<T> {
  readonly value: T;
  readonly label: string;
  /** Texto do badge dentro do botão (ex.: `-17%`). Ausente/vazio = sem badge. */
  readonly badge?: string;
  /** `background` CSS aplicado enquanto a opção está selecionada. */
  readonly activeBackground?: string;
  /** `box-shadow` CSS aplicado enquanto a opção está selecionada. */
  readonly activeShadow?: string;
  /** Classe do badge com a opção selecionada. */
  readonly badgeActiveClass?: string;
  /** Classe do badge com a opção não selecionada. */
  readonly badgeInactiveClass?: string;
}

const CONTAINER_BASE = 'inline-flex items-center gap-1 rounded-full p-1';
const CONTAINER_CHROME = 'bg-surface-sunken border border-edge';

/**
 * Sem `text-*` aqui de propósito: o tamanho vem do `textClass`, senão duas
 * classes de font-size disputariam por ordem de folha, não por ordem no atributo.
 *
 * O foco usa `outline`, NÃO `ring`: o `ring` do Tailwind compila para
 * `box-shadow`, e o `[style.box-shadow]` inline da pílula ativa (ou o `none` da
 * inativa) sobrescreve a classe — o indicador simplesmente não aparecia. Pelo
 * mesmo motivo não pode existir `outline-none` aqui: em Tailwind v4 ele zera a
 * var `--tw-outline-style` que o `outline-2` consome, anulando o foco.
 */
const SEGMENT_BASE =
  'relative border-none bg-transparent px-5 py-2 rounded-full font-body font-semibold ' +
  'cursor-pointer inline-flex items-center gap-2 min-h-[44px] transition-colors duration-200 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500';
const SEGMENT_ACTIVE = 'text-white';
/* neutral-600, não 500: o trilho default é bg-surface-sunken (#f5f5f5) e
   #737373 sobre ele dá 4,34:1 — reprova AA. #525252 dá 7,17:1. */
const SEGMENT_INACTIVE = 'text-fg-muted hover:text-fg';

/* O chip é texto de 10,5px: precisa dos 4,5:1 cheios, e o fundo dele é o
   pill JÁ pintado — ou seja, o contraste conta a composição, não a cor do
   pill. `bg-white/25` clareava o acento e derrubava o branco para 3,77:1
   (laranja) / 3,40:1 (verde); em `bg-black/25` sobem para 8,55:1 e 8,25:1.
   Inativo: `bg-emerald-600` do Tailwind (#009966) dava 3,65:1 — reprovava, e
   ainda era verde fora da rampa do projeto; `success-800` dá 5,49:1. */
const BADGE_BASE = 'text-[10.5px] font-bold px-2 py-0.5 rounded-full tracking-[0.04em] text-white';
const BADGE_ACTIVE = 'bg-black/25';
const BADGE_INACTIVE = 'bg-success-800';

/**
 * Visual novo: o canto vence o que o CSS de três telas dá ao trilho, e o fundo é o dos outros
 * seletores, porque o `bg-surface-sunken` das telas some no cartão escuro.
 */
const NEXT_CONTAINER = `${CHOICE_GROUP} max-w-full rounded-full! ${CHOICE_FILL_OVER} ${CHOICE_SCROLL}`;
/** Dentro de um formulário: a caixa de um campo (48px, contorno), com as opções em partes iguais. */
const NEXT_FIELD =
  `${CHOICE_GROUP} w-full max-w-full rounded-field! bg-transparent! shadow-none! p-0.5! gap-0! border-0! ` +
  `ring-1 ring-inset ring-edge-field ${CHOICE_SCROLL}`;
/** O canto da opção e do marcador, 2px para dentro do canto do campo. */
const FIELD_CORNER = 'rounded-xl!';
/** Um verde só nos dois estados: o par da escolha (branco ou preto) não deixa um fundo translúcido. */
const NEXT_BADGE = 'text-xs font-semibold px-2 py-0.5 rounded-full bg-success-800 text-white';

/**
 * Toggle segmentado de seleção única — o seletor de ciclo de cobrança
 * (Mensal / Anual) de `/billing` e da landing.
 *
 * Semântica: `role="radiogroup"` + `role="radio"` + `aria-checked`. Não existe
 * `tabpanel` algum sob o controle e nada de `aria-controls`: ele só troca o
 * DADO exibido (preço, sufixo do período), e a seleção é sempre única — logo
 * radiogroup, não `tablist`, que exige painéis de verdade. Mesma leitura que o
 * `FilterChipGroup` já faz.
 *
 * Teclado: setas / Home / End movem SOMENTE o foco, Enter / Espaço confirmam —
 * a variante "selection does not follow focus" do APG, coerente com o
 * `FilterChipGroup`, porque confirmar aqui repreça a grade de planos inteira.
 *
 * No visual novo a escolhida tem a MESMA cara dos outros seletores: os acentos por opção
 * (`activeBackground`, `activeShadow`, `activeClass`, `inactiveClass`, badge) deixam de valer.
 * Ficam a moldura e a largura do trilho (`containerClass`) e a medida do texto (`textClass`).
 */
@Component({
  selector: 'app-segmented-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block next:max-w-full', '[class.next:block]': 'field()' },
  imports: [SelectionMarker],
  template: `
    <div
      role="radiogroup"
      [class]="containerClasses()"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-labelledby]="ariaLabelledby()"
      (keydown)="keyboard.onKeydown($event)"
      (focusin)="keyboard.onFocusIn($event)"
      (focusout)="keyboard.onFocusOut($event)"
    >
      @if (next()) {
        <span [appSelectionMarker]="value()" [among]="options()" [class]="corner()"></span>
      }
      @for (option of options(); track option.value; let i = $index) {
        <button
          #segment
          type="button"
          role="radio"
          [attr.aria-checked]="option.value === value()"
          [attr.tabindex]="i === keyboard.index() ? 0 : -1"
          [class]="segmentClass(option)"
          [style.background]="segmentBackground(option)"
          [style.box-shadow]="segmentShadow(option)"
          (click)="select(option.value)"
        >
          {{ option.label }}
          @if (option.badge) {
            <span [class]="badgeClass(option)">{{ option.badge }}</span>
          }
        </button>
      }
    </div>
  `,
})
export class SegmentedToggle<T> {
  readonly options = input.required<readonly SegmentedToggleOption<T>[]>();
  /** Valor selecionado. Um valor fora da lista deixa o grupo sem opção marcada. */
  readonly value = input.required<T>();
  readonly ariaLabel = input<string | null>(null);
  /** Alternativa ao `ariaLabel` quando já existe rótulo visível na página. */
  readonly ariaLabelledby = input<string | null>(null);
  /** Moldura do trilho (fundo/borda/sombra) — muda entre app e landing. */
  readonly containerClass = input(CONTAINER_CHROME);
  /** Cor do texto da opção não selecionada, incluindo o hover. */
  readonly inactiveClass = input(SEGMENT_INACTIVE);
  /**
   * Cor do texto da opção selecionada. O default assume acento escuro (billing,
   * landing); quem pinta o pill de claro precisa trocar por um texto escuro.
   */
  readonly activeClass = input(SEGMENT_ACTIVE);
  /** Tamanho do texto das opções. Substitui, não acumula. */
  readonly textClass = input('text-sm');

  /**
   * Visual novo: o toggle é um CAMPO do formulário ('Frequência'), com a altura, o canto e o contorno
   * dos outros campos e as opções dividindo a largura. Sem efeito no visual de hoje.
   */
  readonly field = input(false, { transform: booleanAttribute });

  readonly selectionChange = output<T>();

  protected readonly next = inject(UiNext).on;
  private readonly segments = viewChildren<ElementRef<HTMLButtonElement>>('segment');

  private readonly look = computed(() => {
    if (!this.next()) return '';
    return ` ${this.field() ? NEXT_FIELD : NEXT_CONTAINER}`;
  });
  protected readonly corner = computed(() => (this.field() ? FIELD_CORNER : ''));

  protected readonly containerClasses = computed(
    () => `${CONTAINER_BASE} ${this.containerClass()}${this.look()}`,
  );

  protected readonly keyboard = new RovingChoice<T>({
    options: this.options,
    value: this.value,
    items: this.segments,
    choose: (value) => this.select(value),
  });

  protected segmentClass(option: SegmentedToggleOption<T>): string {
    const chosen = option.value === this.value();
    if (this.next()) {
      return this.field()
        ? `${choiceOption(chosen, FIELD_CORNER)} flex-1 px-3 text-base`
        : `${choiceOption(chosen)} px-5 ${this.textClass()}`;
    }
    const state = chosen ? this.activeClass() : this.inactiveClass();
    return `${SEGMENT_BASE} ${this.textClass()} ${state}`;
  }

  /** `null` no visual novo: quem pinta é o marcador. */
  protected segmentBackground(option: SegmentedToggleOption<T>): string | null {
    if (this.next()) return null;
    return option.value === this.value()
      ? (option.activeBackground ?? 'transparent')
      : 'transparent';
  }

  protected segmentShadow(option: SegmentedToggleOption<T>): string | null {
    if (this.next()) return null;
    return option.value === this.value() ? (option.activeShadow ?? 'none') : 'none';
  }

  protected badgeClass(option: SegmentedToggleOption<T>): string {
    if (this.next()) return NEXT_BADGE;
    const state =
      option.value === this.value()
        ? (option.badgeActiveClass ?? BADGE_ACTIVE)
        : (option.badgeInactiveClass ?? BADGE_INACTIVE);
    return `${BADGE_BASE} ${state}`;
  }

  protected select(optionValue: T): void {
    this.selectionChange.emit(optionValue);
  }
}
