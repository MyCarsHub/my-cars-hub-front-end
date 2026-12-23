import {
  DestroyRef,
  Directive,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

import { prefersReducedMotion } from '../../../utils/spring';

/*
 * A ESCOLHA NO VISUAL NOVO: uma cara só para os quatro seletores (chips, pílulas, toggle e abas).
 * O marcador é que pinta; a opção é texto por cima dele. Branco com texto preto no escuro, o par
 * trocado no claro (preto com texto branco), que é o que aparece num cartão branco.
 */

/**
 * O grupo do marcador. Ele é uma camada própria e o marcador fica no fundo dela (`-z-1`): o Safari do
 * iPhone, numa fileira que rola e se apaga na borda (`mask-image`), pintava o marcador, que anda com
 * `translate3d`, por cima do texto escolhido, e `z-index` na opção não resolvia.
 */
export const CHOICE_GROUP = 'relative isolate';

/** Fileira que rola dentro dela mesma, sem barra à vista. */
export const CHOICE_SCROLL = 'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/** Fundo de controle parado: aparece tanto na página quanto dentro de um cartão. */
export const CHOICE_FILL = 'bg-fg/[0.07]';
/** O mesmo fundo onde a tela já manda outro. Escrito por extenso: o Tailwind só gera o que lê. */
export const CHOICE_FILL_OVER = 'bg-fg/[0.07]!';

/** Ligado, fora de um seletor (o filtro aplicado): o mesmo par de cores do marcador. */
export const CHOICE_CHOSEN = 'bg-black text-white dark:bg-white dark:text-black';

/**
 * A opção, sem tamanho de letra nem respiro lateral, que são de cada seletor. `rounded-full!`
 * porque três telas arredondam a opção pelo CSS da página, que vence utilitário.
 */
const OPTION =
  'relative inline-flex items-center justify-center gap-1.5 min-h-[44px] shrink-0 ' +
  'border-0 whitespace-nowrap cursor-pointer select-none transition-colors duration-200 ' +
  'motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-primary-500';
const OPTION_ON = 'text-white dark:text-black font-semibold';
const OPTION_OFF = 'text-fg-muted hover:text-fg font-medium';

export function choiceOption(chosen: boolean, corner = 'rounded-full!'): string {
  return `${OPTION} ${corner} ${chosen ? OPTION_ON : OPTION_OFF}`;
}

const LOOK = 'absolute -z-1 top-0 left-0 rounded-full bg-black dark:bg-white pointer-events-none';
const SLIDE =
  'transition-[transform,width,height] duration-enter ease-ios motion-reduce:transition-none';

/** Quanto da opção vizinha fica à vista ao lado da escolhida: mostra que há mais para o lado. */
const PEEK = 48;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * O marcador que desliza até a opção escolhida. Vai DENTRO do grupo (`CHOICE_GROUP`), antes das
 * opções, e acha sozinho a marcada pelo `aria-checked` / `aria-selected`:
 *
 * ```html
 * <span [appSelectionMarker]="value()" [among]="options()"></span>
 * ```
 *
 * Mede de novo quando o valor, as opções ou o tamanho de qualquer uma mudam (contagem nova, letra
 * que chegou, aparelho girado), e rola a fileira, nunca a página, para a escolhida ficar à vista.
 * Na primeira vez ele já nasce no lugar. Sem opção marcada, some.
 */
@Directive({
  selector: 'span[appSelectionMarker]',
  host: {
    'data-thumb': '',
    'aria-hidden': 'true',
    '[class]': 'look()',
    '[class.opacity-0]': '!box()',
    '[style.width.px]': 'box()?.width ?? 0',
    '[style.height.px]': 'box()?.height ?? 0',
    '[style.transform]': 'transform()',
  },
})
export class SelectionMarker {
  /** O valor escolhido: mudou, o marcador anda. */
  readonly value = input.required<unknown>({ alias: 'appSelectionMarker' });
  /** As opções do grupo: mudaram, mede de novo. */
  readonly among = input.required<unknown>();

  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly box = signal<Box | null>(null);
  /** Só desliza depois do primeiro quadro no lugar: ao abrir a tela ele não vem voando. */
  private readonly settled = signal(false);

  protected readonly look = computed(() => (this.settled() ? `${LOOK} ${SLIDE}` : LOOK));
  protected readonly transform = computed(
    () => `translate3d(${this.box()?.x ?? 0}px,${this.box()?.y ?? 0}px,0)`,
  );

  private observer: ResizeObserver | null = null;
  private room = 0;

  constructor() {
    afterRenderEffect(() => {
      this.value();
      this.among();
      untracked(() => {
        this.watch();
        this.measure();
      });
    });
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());
  }

  /** A fileira e cada opção: uma vizinha que alarga empurra a escolhida sem mudar o tamanho dela. */
  private watch(): void {
    const row = this.host.parentElement;
    if (!row || typeof ResizeObserver !== 'function') return;
    this.observer ??= new ResizeObserver(() => this.measure());
    this.observer.disconnect();
    this.observer.observe(row);
    for (const option of Array.from(row.children)) {
      if (option !== this.host) this.observer.observe(option);
    }
  }

  private measure(): void {
    const row = this.host.parentElement;
    const chosen = row?.querySelector<HTMLElement>('[aria-checked="true"],[aria-selected="true"]');
    if (!row || !chosen) {
      this.box.set(null);
      this.settled.set(false);
      return;
    }
    // Escondido (folha fechada, aba oculta): o ResizeObserver avisa quando aparecer.
    if (chosen.offsetWidth === 0) return;

    const before = this.box();
    const next: Box = {
      x: chosen.offsetLeft,
      y: chosen.offsetTop,
      width: chosen.offsetWidth,
      height: chosen.offsetHeight,
    };
    const moved =
      before?.x !== next.x ||
      before.y !== next.y ||
      before.width !== next.width ||
      before.height !== next.height;
    const resized = row.clientWidth !== this.room;
    this.room = row.clientWidth;
    if (moved) this.box.set(next);
    if (moved || resized) this.reveal(row, next, before !== null && !resized);
    if (!before) requestAnimationFrame(() => this.settled.set(this.box() !== null));
  }

  /** Só a fileira rola, nunca a página. */
  private reveal(row: HTMLElement, chosen: Box, glide: boolean): void {
    const end = chosen.x + chosen.width;
    let left: number;
    if (chosen.x - PEEK < row.scrollLeft) left = Math.max(0, chosen.x - PEEK);
    else if (end + PEEK > row.scrollLeft + row.clientWidth) left = end - row.clientWidth + PEEK;
    else return;
    if (glide && !prefersReducedMotion() && typeof row.scrollTo === 'function') {
      row.scrollTo({ left, behavior: 'smooth' });
    } else {
      row.scrollLeft = left;
    }
  }
}
