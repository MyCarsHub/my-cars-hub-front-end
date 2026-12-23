import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';

/** `dark` é o neutro: o cartão que não afirma nem "em dia" nem "atenção". */
export type PaintedTone = 'orange' | 'green' | 'blue' | 'white' | 'dark';

const FILL: Record<PaintedTone, string> = {
  dark: 'bg-black dark:bg-surface',
  orange: 'bg-primary-500',
  green: 'bg-emerald-700',
  blue: 'bg-brand-blue',
  white: 'bg-white',
};

/** Tinta sobre cada cor: branca no laranja, no verde e no escuro, preta no azul oficial e no branco. */
const INK: Record<PaintedTone, string> = {
  dark: 'text-white',
  orange: 'text-white',
  green: 'text-white',
  blue: 'text-on-brand-blue',
  white: 'text-black',
};

/**
 * Cartão pintado: cor sólida, como o hero do motorista e o ARR do admin. Texto branco no
 * laranja e no verde, preto no azul e no branco. Degradê só na Assinatura. Um ou dois por tela;
 * os cartões de apoio ficam neutros.
 */
@Component({
  selector: 'app-painted-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClass()',
    '[attr.data-tone]': 'tone()',
  },
  template: `<ng-content />`,
})
export class PaintedCard {
  readonly tone = input.required<PaintedTone>();

  protected readonly hostClass = computed(
    () =>
      `enter-up rounded-card ${INK[this.tone()]} p-card sm:p-6 flex flex-col gap-4 min-w-0 ` +
      `transition-colors duration-300 motion-reduce:transition-none ${FILL[this.tone()]}`,
  );
}

/** Arco e trilho do anel por cor do cartão. No branco o arco é o verde de destaque. */
const ARC: Record<PaintedTone, readonly [arc: string, track: string]> = {
  dark: ['var(--color-white)', 'rgb(255 255 255 / 0.25)'],
  orange: ['var(--color-white)', 'rgb(255 255 255 / 0.25)'],
  green: ['var(--color-white)', 'rgb(255 255 255 / 0.25)'],
  blue: ['var(--color-black)', 'rgb(0 0 0 / 0.15)'],
  white: ['var(--color-emerald-700)', 'rgb(0 0 0 / 0.1)'],
};
const RING_UNIT = 'text-[10.5px] sm:text-xs next:text-xs leading-4 mt-0.5 '; // gate-ok: fe-loose-font-size moved from this file's template, today's look must not move a pixel

/** Anel do hero: arco sobre o trilho translúcido, com o miolo na cor do cartão. */
@Component({
  selector: 'app-painted-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'img',
    '[attr.aria-label]': 'ariaLabel()',
    class: 'shrink-0 relative block size-[72px] sm:size-[88px] rounded-full',
    '[style.background]': 'background()',
  },
  template: `
    <div
      class="absolute inset-[7px] rounded-full flex flex-col items-center justify-center"
      [class]="fill()"
    >
      <span class="text-base sm:text-xl font-bold tabular-nums leading-none">{{ value() }}</span>
      <span [class]="unitClass()">{{ unit() }}</span>
    </div>
  `,
})
export class PaintedRing {
  readonly tone = input.required<PaintedTone>();
  /** Fração preenchida, de 0 a 100. */
  readonly percent = input.required<number>();
  readonly value = input.required<string>();
  readonly unit = input.required<string>();
  readonly ariaLabel = input.required<string>();

  protected readonly fill = computed(() => `${FILL[this.tone()]} ${INK[this.tone()]}`);
  protected readonly unitClass = computed(
    () => RING_UNIT + (INK[this.tone()] === 'text-white' ? 'text-white/85 next:text-white' : INK[this.tone()]),
  );
  protected readonly background = computed(() => {
    const deg = Math.round((Math.min(100, Math.max(0, this.percent())) / 100) * 360);
    const [arc, track] = ARC[this.tone()];
    return `conic-gradient(${arc} ${deg}deg, ${track} 0)`;
  });
}

export interface PaintedStat {
  readonly label: string;
  readonly value: string;
}

/**
 * Linha de números no pé do cartão. Quatro colunas não cabem em 375px com centavos. No visual
 * novo não há linha acima dela e a coluna tem largura mínima: quando falta espaço o número desce
 * para a linha de baixo, nunca é cortado.
 */
@Component({
  selector: 'dl[appPaintedStats]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styles: `
    .ui-next dl[appPaintedStats]:not(.theme-paper *) {
      grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
      gap: calc(var(--spacing) * 4) calc(var(--spacing) * 3);
      padding-top: var(--spacing);
      border-top-width: 0;
    }
    .ui-next dl[appPaintedStats]:not(.theme-paper *) dt {
      font-size: var(--text-sm);
      line-height: calc(var(--spacing) * 4.5);
      white-space: normal;
      color: inherit;
    }
    .ui-next dl[appPaintedStats]:not(.theme-paper *) dd {
      font-size: var(--text-lg);
      line-height: var(--text-lg--line-height);
      white-space: normal;
      overflow-wrap: break-word;
    }
  `,
  host: {
    class: 'm-0 grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-3 sm:gap-2 border-t pt-3',
    '[class]': 'dark() ? "border-black/15" : "border-white/25"',
  },
  template: `
    @for (stat of stats(); track stat.label) {
      <div class="min-w-0 flex flex-col-reverse gap-0.5">
        <dt class="text-xs truncate" [class]="dark() ? 'text-black' : 'text-white/85'">{{ stat.label }}</dt>
        <dd class="m-0 text-sm sm:text-lg font-semibold tabular-nums truncate">{{ stat.value }}</dd>
      </div>
    }
  `,
})
export class PaintedStats {
  private readonly card = inject(PaintedCard, { optional: true });

  readonly stats = input.required<readonly PaintedStat[]>();
  /** Só muda a tinta (preta no azul e no branco). Sem ela vale a cor do cartão em volta. */
  readonly tone = input<PaintedTone | null>(null);
  protected readonly dark = computed(
    () => INK[this.tone() ?? this.card?.tone() ?? 'orange'] !== 'text-white',
  );
}

/** No visual novo é preto com texto e ícone brancos em toda cor, no claro e no escuro (menos no cartão escuro, onde sumiria). */
const ACTION_NEXT = 'next:bg-black next:text-white next:dark:text-white ';
const ACTION: Record<PaintedTone, string> = {
  dark: 'bg-surface-strong text-fg focus-visible:ring-white focus-visible:ring-offset-black',
  orange:
    ACTION_NEXT +
    'bg-surface text-primary-700 dark:text-primary-400 focus-visible:ring-surface focus-visible:ring-offset-primary-500',
  green:
    ACTION_NEXT +
    'bg-surface text-emerald-700 dark:text-emerald-300 focus-visible:ring-surface focus-visible:ring-offset-emerald-700',
  blue: 'bg-black text-white focus-visible:ring-black focus-visible:ring-offset-brand-blue',
  white: 'bg-black text-white focus-visible:ring-black focus-visible:ring-offset-white',
};

/** O único botão do cartão: superfície com o texto da marca, ou preto sobre o azul e o branco. */
@Component({
  selector: 'a[appPaintedAction]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `<ng-content />`,
})
export class PaintedAction {
  readonly tone = input.required<PaintedTone>();

  protected readonly hostClass = computed(
    () =>
      'press self-stretch sm:self-start min-h-11 next:min-h-action px-5 rounded-button text-sm font-semibold ' +
      'inline-flex items-center justify-center gap-2 cursor-pointer no-underline ' +
      `focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${ACTION[this.tone()]}`,
  );
}
