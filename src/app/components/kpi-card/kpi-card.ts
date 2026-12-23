import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { Router, type Params } from '@angular/router';

import { UiNext } from '../../services/ui-next.service';
import { Icon } from '../core/icon/icon';
import type { IconName } from '../core/icon/icon-set';
import { countUp } from './kpi-count-up';
import { KpiBlocks, KpiDrawing, KpiParts, KpiRing, drawingOf, shareOf } from './kpi-drawing';
import {
  KpiCardSize,
  KpiCardTone,
  KpiCardVariant,
  KpiDelta,
  KpiFace,
  KpiFaceState,
} from './kpi-face';
import { drawingInk, emptyBlock, nextFace } from './kpi-face-next';
import { todayFace } from './kpi-face-today';
import { figureSize, fitSize, splitFigure } from './kpi-figure';
import { KpiFigureText } from './kpi-figure-text';
import { KpiNumberFormat, formatKpiNumber } from './kpi-number';

export type { KpiDrawing, KpiParts } from './kpi-drawing';
export type { KpiCardSize, KpiCardTone, KpiCardVariant, KpiDelta } from './kpi-face';
export { formatKpiNumber, type KpiNumberFormat } from './kpi-number';

/**
 * THE KPI card: small label, big number, small caption. Every page renders its stat numbers with
 * it, so a colour, radius, number format or motion changes in one place.
 *
 * The host IS the card (`<div app-kpi-card ...>`), so it stays a direct grid child and a `div`.
 * Lay the strip out with `app-summary-grid`; the card owns only its own surface.
 *
 * The number:
 * - a `string` value is shown as is;
 * - a `number` value with `numberFormat` (or a `format` function), or `countTo`, is formatted
 *   and COUNTS to the number (from 0 on first load, from the previous number on later
 *   changes). Turn it off with `[countUp]="false"` for numbers that change often; it is also
 *   off under `prefers-reduced-motion`;
 * - `null` shows nothing (`placeholder="none"`), a dash (`"dash"`) or the bar (`"skeleton"`).
 *   `loading` always shows the bar and keeps the label, so the card never changes height.
 *
 * `link` (route) or `pressable` (+ `(pressed)`) makes the whole card a keyboard-operable
 * link/button with press feedback.
 *
 * Two looks, one component (`UiNext`): the classes come from `kpi-face-today` or `kpi-face-next`.
 * In the new look the number is split into number and unit, and `parts` (x of y) is drawn.
 */
@Component({
  selector: 'div[app-kpi-card]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, KpiFigureText, KpiRing, KpiBlocks],
  encapsulation: ViewEncapsulation.None,
  /*
   * New look: the cards of one strip (up to six, nothing else in the grid) have ONE height, in
   * every row. The rule lives here because the card is what every strip has, written by hand or
   * with `app-summary-grid`; a grid with anything else in it keeps the height of each row.
   */
  styles: `
    .ui-next .grid:has(> [app-kpi-card]):not(:has(> :not([app-kpi-card]), > :nth-child(7))) {
      grid-auto-rows: 1fr;
    }
  `,
  host: {
    '[class]': 'face().card',
    '[attr.role]': 'role()',
    '[attr.tabindex]': 'interactive() ? 0 : null',
    '[attr.aria-pressed]': 'pressable() && link() === null && selected() !== null ? selected() : null',
    '[attr.aria-label]': 'ariaLabel()',
    '[style.--stagger-i]': 'stagger()',
    '(click)': 'activate()',
    '(keydown.enter)': 'onKey($event)',
    '(keydown.space)': 'onKey($event)',
  },
  template: `
    <p [class]="face().label">
      <i [class]="face().icon">
        @if (drawnIcon(); as name) {
          <app-icon [name]="name" [size]="16" />
        } @else {
          <ng-content select="[kpiIcon]" />
        }
      </i>
      <span [class]="face().labelText">{{ label() }}</span>
      @if (ring(); as parts) {
        <app-kpi-ring
          class="col-start-2 row-start-1 row-span-2 ml-auto -mt-1.5 -mr-1.5"
          [class]="ink()"
          [parts]="parts"
          [ink]="variant() === 'light' ? 'text-black' : ''"
        />
      }
      @if (selected()) {
        <span data-kpi-filtering [class]="face().tag">Filtrando</span>
      }
    </p>
    @if (waiting()) {
      <div [class]="face().skeleton"></div>
    } @else {
      @if (view(); as v) {
        <p [class]="face().value" [style.--kpi-fit]="fit().full" [style.--kpi-fit-sm]="fit().small" data-kpi-value>
          @if (figure(); as f) {
            <app-kpi-figure [figure]="f" [final]="finalFigure()" [text]="v.full" />
          } @else if (v.compact !== null) {
            <span class="md:hidden">{{ v.compact }}</span>
            <span class="hidden md:inline">{{ v.full }}</span>
          } @else {
            {{ v.full }}
          }
        </p>
      } @else if (placeholder() === 'dash') {
        <p [class]="face().value" [style.--kpi-fit]="fit().full" [style.--kpi-fit-sm]="fit().small" data-kpi-value>—</p>
      }
      @if (blocks(); as parts) {
        <app-kpi-blocks [class]="ink()" [parts]="parts" [empty]="emptyBlock()" />
      }
      @if (face().spacer) {
        <span aria-hidden="true" [class]="face().spacer" data-kpi-spacer></span>
      }
      @if (delta(); as d) {
        @if (d.chip) {
          <p data-kpi-delta [class]="face().deltaRow">
            <span data-kpi-chip [class]="face().chip">{{ d.chip }}</span>
            <span class="min-w-0">{{ d.text }}</span>
          </p>
        } @else {
          <p data-kpi-delta [class]="face().deltaText">{{ d.text }}</p>
        }
      }
      @if (detail() !== null) {
        <p data-kpi-detail [class]="detailCompact() !== null ? face().detail + ' hidden md:block' : face().detail">
          {{ detail() }}
        </p>
      }
      @if (detailCompact() !== null) {
        <p data-kpi-detail [class]="face().detail + ' md:hidden'">{{ detailCompact() }}</p>
      }
      @if (barShare() !== null) {
        <div [class]="face().bar" aria-hidden="true" data-kpi-progress>
          <div [class]="face().barFill" [style.width.%]="progressPct()"></div>
        </div>
      }
    }
  `,
})
export class KpiCard {
  readonly variant = input<KpiCardVariant>('white');
  readonly label = input.required<string>();
  readonly value = input<string | number | null>(null);
  readonly detail = input<string | null>(null);
  /** Shows a bar where the number goes, keeping the label: the card never changes height. */
  readonly loading = input(false);

  /** Legenda mais curta para telas abaixo de `md`; sem ela, `detail` vale em todas. */
  readonly detailCompact = input<string | null>(null);
  /** Número que o cartão CONTA; vence `value`. Sem `numberFormat`/`format`, inteiro pt-BR. */
  readonly countTo = input<number | null>(null);
  /** Formato pronto do número (veja `KpiNumberFormat`); `format` vence quando informado. */
  readonly numberFormat = input<KpiNumberFormat | null>(null);
  /** Casas decimais de `decimal`/`percent`/`ratio`. */
  readonly decimals = input<number | null>(null);
  /** Texto colado antes/depois do número formatado (ex.: `≈`, ` dias`). */
  readonly prefix = input('');
  readonly suffix = input('');
  /** Formatação própria do número (vence `numberFormat`). */
  readonly format = input<((n: number) => string) | null>(null);
  /** Texto do número abaixo de `md`; sem ele, o formato vale em todas as telas. */
  readonly formatCompact = input<((n: number) => string) | null>(null);
  /** Conta o número até o valor. Desligue para números que mudam toda hora. */
  readonly countUp = input(true);
  /** O que mostrar quando não há número (`value` null). */
  readonly placeholder = input<'none' | 'dash' | 'skeleton'>('none');
  /** Número ancorado no pé do cartão e altura mínima, para uma fileira de cartões iguais. */
  readonly anchored = input(false);
  /**
   * Com `anchored`: o número fica logo abaixo do rótulo e o rodapé (variação, legenda) desce
   * para o pé. Numa fileira em que uns cartões têm variação e outros não, os números ficam na
   * mesma altura, como no desenho da Visão geral.
   */
  readonly valueTop = input(false);
  readonly size = input<KpiCardSize>('regular');
  /** Cor do número nas variantes não pintadas (as pintadas têm a tinta delas). */
  readonly tone = input<KpiCardTone>('default');
  /** Linha de variação (texto colorido, sem bolinha). */
  readonly delta = input<KpiDelta | null>(null);
  /** Barra de progresso 0..1 no pé do cartão. */
  readonly progress = input<number | null>(null);
  /**
   * New look only: the card's own x of y, drawn (`drawing`). Pass REAL numbers the page already
   * shows; without them nothing is drawn.
   */
  readonly parts = input<KpiParts | null>(null);
  readonly drawing = input<KpiDrawing>('auto');
  /** New look only: the card's icon from the app's own set. Wins over the `kpiIcon` slot. */
  readonly icon = input<IconName | null>(null);
  /** New look, on the white card: the icon in black, not in the green of a good number. */
  readonly plainIcon = input(false);
  /** Índice da entrada em escada (40ms por índice); liga `enter-up lift`. */
  readonly stagger = input<number | null>(null);

  /** Rota que o cartão inteiro abre (vira `role="link"`). */
  readonly link = input<string | readonly unknown[] | null>(null);
  readonly linkQueryParams = input<Params | null>(null);
  /** Cartão-botão: emite `pressed` no clique/Enter/Espaço (`role="button"`). */
  readonly pressable = input(false);
  /** Nome acessível do cartão clicável (o padrão é o conteúdo). */
  readonly ariaLabel = input<string | null>(null);
  /** The label wraps onto a second line instead of being cut with "…" (the new look always does). */
  readonly wrapLabel = input(false);
  readonly pressed = output<void>();
  /**
   * The card is the list's active filter (a pressable tile, Multas 15/12): a 2px ring around it,
   * a small "Filtrando" tag after the label and `aria-pressed`. `null` (the default) = not a
   * toggle: no `aria-pressed` at all, so a plain pressable tile ("Lançar custo") stays a button.
   */
  readonly selected = input<boolean | null>(null);

  private readonly router = inject(Router);
  private readonly next = inject(UiNext).on;
  protected readonly drawnIcon = computed(() => (this.next() ? this.icon() : null));

  protected readonly interactive = computed(() => this.link() !== null || this.pressable());
  protected readonly role = computed(() =>
    this.link() !== null ? 'link' : this.pressable() ? 'button' : null,
  );
  protected readonly waiting = computed(
    () => this.loading() || (this.view() === null && this.placeholder() === 'skeleton'),
  );

  private readonly drawn = computed(() =>
    this.next() && !this.waiting() ? drawingOf(this.parts(), this.drawing()) : null,
  );
  protected readonly ring = computed(() => (this.drawn() === 'ring' ? this.parts() : null));
  protected readonly blocks = computed(() => (this.drawn() === 'blocks' ? this.parts() : null));
  protected readonly ink = computed(() => drawingInk(this.variant(), this.tone()));
  protected readonly emptyBlock = computed(() => emptyBlock(this.variant()));
  protected readonly barShare = computed(() => {
    const parts = this.parts();
    return this.drawn() === 'bar' && parts ? shareOf(parts) : this.progress();
  });
  protected readonly progressPct = computed(() =>
    Math.max(0, Math.min(1, this.barShare() ?? 0)) * 100,
  );

  private readonly state = computed<KpiFaceState>(() => ({
    variant: this.variant(),
    plainIcon: this.plainIcon(),
    size: this.size(),
    tone: this.tone(),
    anchored: this.anchored(),
    valueTop: this.valueTop(),
    wrapLabel: this.wrapLabel(),
    entering: this.stagger() !== null,
    interactive: this.interactive(),
    selected: this.selected() === true,
    delta: this.delta()?.tone ?? 'neutral',
    foot:
      this.anchored() ||
      this.loading() ||
      this.delta() !== null ||
      this.detail() !== null ||
      this.barShare() !== null,
    ring: this.ring() !== null,
    words: this.finalFigure().words,
  }));
  /** Every class of the card, from the look that is on. */
  protected readonly face = computed<KpiFace>(() =>
    this.next() ? nextFace(this.state()) : todayFace(this.state()),
  );

  /** The number to show, when the card has one (else the value is plain text or absent). */
  private readonly numeric = computed<number | null>(() => {
    const target = this.countTo();
    if (target !== null) return target;
    const v = this.value();
    const hasFormat = this.numberFormat() !== null || this.format() !== null;
    return typeof v === 'number' && hasFormat ? v : null;
  });
  private readonly shown = countUp(this.numeric, this.countUp, this.loading);

  private readonly formatter = computed<(n: number) => string>(() => {
    const custom = this.format();
    const kind = this.numberFormat() ?? 'integer';
    const decimals = this.decimals();
    const prefix = this.prefix();
    const suffix = this.suffix();
    const base = custom ?? ((n: number) => formatKpiNumber(kind, n, decimals));
    return (n) => prefix + base(n) + suffix;
  });

  protected readonly view = computed<{ full: string; compact: string | null } | null>(() => {
    if (this.numeric() === null) {
      const v = this.value();
      return v === null ? null : { full: this.prefix() + String(v) + this.suffix(), compact: null };
    }
    const n = this.shown();
    if (n === null) return null;
    return { full: this.formatter()(n), compact: this.compactText(n) };
  });
  /** New look: the number and its unit, apart. It always fits, so `formatCompact` is not needed. */
  protected readonly figure = computed(() => {
    const v = this.view();
    return v && this.next() ? splitFigure(v.full) : null;
  });

  /**
   * Size of the number from its FINAL text, not the frame on screen: the count-up passes through
   * shorter texts ("R$ 0,00") and the size must not jump while it counts.
   */
  private readonly finalText = computed<{ full: string; small: string }>(() => {
    const target = this.numeric();
    if (target === null) {
      const v = this.value();
      const full = v === null ? '—' : this.prefix() + String(v) + this.suffix();
      return { full, small: full };
    }
    const full = this.formatter()(target);
    return { full, small: this.compactText(target) ?? full };
  });
  protected readonly finalFigure = computed(() => splitFigure(this.finalText().full));
  protected readonly fit = computed<{ full: string; small: string | null }>(() => {
    const { full, small } = this.finalText();
    if (!this.next()) return { full: fitSize(full), small: fitSize(small) };
    const figure = this.finalFigure();
    const cap = this.size() === 'compact' || figure.words ? 'var(--text-figure-sm)' : 'var(--text-figure)';
    return { full: figureSize(figure, cap), small: null };
  });

  private compactText(n: number): string | null {
    const compact = this.formatCompact();
    return compact ? this.prefix() + compact(n) + this.suffix() : null;
  }

  protected activate(): void {
    if (!this.interactive()) return;
    this.pressed.emit();
    const link = this.link();
    if (link !== null) {
      void this.router.navigate(typeof link === 'string' ? [link] : [...link], {
        queryParams: this.linkQueryParams() ?? undefined,
      });
    }
  }

  protected onKey(event: Event): void {
    if (!this.interactive()) return;
    event.preventDefault();
    this.activate();
  }
}
