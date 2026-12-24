import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { brlFromCents } from '../../../utils/fine-display';
import { Spring, prefersReducedMotion } from '../../../utils/spring';
import { countUp } from '../../kpi-card/kpi-count-up';
import { splitFigure } from '../../kpi-card/kpi-figure';
import { LitCar } from '../../vehicles/lit-car/lit-car';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { SHEET_CENTERED } from '../bottom-sheet/sheet-look';
import { Icon } from '../icon/icon';
import { UnitBlocks } from '../unit-blocks/unit-blocks';

/** "15 de 25": quantos blocos cheios, de quantos. */
export interface PaintedBlocks {
  readonly on: number;
  readonly total: number;
}

const COUNT_MS = 520;
const HEIGHT_MS = 340;
/** De onde o carro entra, à direita do lugar dele, em px. */
const CAR_FROM_PX = 260;

/**
 * A folha com o bloco laranja (pranchas `LuxoPlano` e `MultasLigarTela`): rótulo, número grande que
 * conta até o novo valor, linha de apoio e o carro 3D; embaixo (celular) ou ao lado (tablet e
 * computador), o conteúdo de quem usa, com os próprios botões. Só no visual novo.
 *
 *   <app-painted-sheet title="Mudar de plano" label="MyCarsHub" figure="Pro"
 *     [blocks]="{ on: 15, total: 25 }" [busy]="saving()" [step]="step()" (closed)="…">
 *     <p paintedLead>15 carros hoje</p>
 *     … linhas, notas e <button appButton full [phase]="…">
 *   </app-painted-sheet>
 *
 * - `amountCents` (dinheiro, conta) ou `figure` (um nome) no lugar do número;
 * - `blocks`: um bloco por unidade, embaixo de `[paintedLead]`; crescendo `on`, os novos enchem e
 *   o carro dá um tranco;
 * - `[paintedArt]`: outro desenho no lugar do carro;
 * - `busy`: trava X, Esc, fundo e arrasto, e a luz passa pelo carro;
 * - `step`: troque-o junto com o conteúdo e, no celular, a altura acompanha macia.
 */
@Component({
  selector: 'app-painted-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Icon, LitCar, UnitBlocks],
  template: `
    <app-bottom-sheet
      variant="bare"
      bareWide
      [title]="title()"
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <div sheetBare class="relative md:grid md:min-h-150 md:grid-cols-[1fr_1.05fr]">
        <div class="art relative h-62.5 overflow-hidden text-white touch-none select-none md:h-auto" data-sheet-handle data-painted-art>
          <span class="absolute top-2 left-1/2 h-[0.3125rem] w-9.5 -translate-x-1/2 rounded-full bg-white/35 md:hidden" aria-hidden="true"></span>
          <div class="absolute top-6 left-6 z-10">
            <p class="text-base leading-5.25">{{ label() }}</p>
            <p class="sr-only">{{ spoken() }}</p>
            <p class="number flex items-baseline tabular-nums" aria-hidden="true" data-painted-figure>
              @if (money(); as m) {
                <small>R$</small><span>{{ m.main }}</span><small class="-ml-1">{{ m.cents }}</small>
              } @else {
                <span class="-ml-0.5">{{ figure() }}</span>
              }
            </p>
            @if (sub(); as line) {
              <p class="text-base leading-5.25">{{ line }}</p>
            }
          </div>
          <div #car class="car absolute">
            <ng-content select="[paintedArt]"><app-lit-car [lit]="busy()" sizes="(min-width: 48rem) 552px, 310px" /></ng-content>
          </div>
        </div>

        <button
          type="button"
          class="press absolute top-3.5 right-3.5 z-20 grid size-11 place-items-center rounded-full bg-white/22 text-white
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-white md:bg-surface-strong md:text-fg md:focus-visible:ring-primary-400"
          aria-label="Fechar"
          data-painted-close
          [attr.aria-disabled]="busy() ? 'true' : null"
          (click)="requestClose()"
        ><app-icon name="close" [size]="20" /></button>

        <div #body class="min-w-0 md:flex md:flex-col">
          <div class="flex min-w-0 grow flex-col px-4.5 pt-4 pb-4.5 md:px-6.5 md:pt-17.5 md:pb-6.5">
            <ng-content select="[paintedLead]" />
            @if (blocks(); as b) {
              <app-unit-blocks class="mt-3 mb-5.5 h-7.5 text-fg" [on]="b.on" [total]="b.total" [max]="30" />
            }
            <ng-content />
          </div>
        </div>
      </div>
    </app-bottom-sheet>
  `,
  styles: `
    .art {
      background: linear-gradient(150deg, var(--color-primary-400), var(--color-primary-500) 46%, var(--color-primary-700));
    }
    .number { gap: 0.3rem; margin: 0.125rem 0 0.0625rem -0.125rem; font-size: 3.75rem; line-height: 4rem; font-weight: 300; letter-spacing: -0.045em; }
    .number small { font-size: 1.375rem; line-height: 1; font-weight: 400; letter-spacing: -0.01em; }
    .car { width: 19.375rem; right: -2.25rem; top: 7.5rem; will-change: transform; }
    @media (min-width: 48rem) {
      .number { font-size: 5rem; line-height: 5.375rem; }
      .number small { font-size: 1.75rem; }
      .car { width: 29.375rem; left: -3.75rem; right: auto; top: 18.125rem; }
    }
    @media (min-width: 64rem) {
      .number { font-size: 5.75rem; line-height: 6.125rem; }
      .car { width: 34.5rem; left: -2.25rem; top: 16.375rem; }
    }
  `,
})
export class PaintedSheet {
  /** O nome da folha, para o leitor de tela. */
  readonly title = input.required<string>();
  readonly label = input.required<string>();
  readonly amountCents = input<number | null>(null);
  readonly figure = input<string>('');
  readonly sub = input<string | null>(null);
  readonly blocks = input<PaintedBlocks | null>(null);
  readonly busy = input(false);
  readonly step = input<unknown>(null);
  readonly closed = output<void>();

  private readonly sheet = viewChild.required(BottomSheet);
  private readonly car = viewChild.required<ElementRef<HTMLElement>>('car');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly injector = inject(Injector);

  /** Abre com o valor pronto; conta só quando a pessoa troca a escolha. */
  private readonly opened = signal(false);
  private readonly reais = countUp(
    computed(() => {
      const cents = this.amountCents();
      return cents === null ? null : Math.floor(cents / 100);
    }),
    this.opened,
    signal(false),
    COUNT_MS,
  );
  protected readonly money = computed(() => {
    const cents = this.amountCents();
    if (cents === null) return null;
    const reais = Math.round(this.reais() ?? Math.floor(cents / 100));
    return { main: splitFigure(brlFromCents(reais * 100)).main, cents: splitFigure(brlFromCents(cents)).tail };
  });
  protected readonly spoken = computed(() => {
    const cents = this.amountCents();
    return cents === null ? this.figure() : brlFromCents(cents);
  });

  private readonly drive = new Spring(0, (x) => {
    this.car().nativeElement.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  });
  private height = 0;
  private easing: Animation | null = null;

  constructor() {
    const life = inject(DestroyRef);
    afterNextRender(() => {
      this.opened.set(true);
      if (!prefersReducedMotion()) {
        this.drive.jump(CAR_FROM_PX);
        this.drive.to(0, { response: 0.7, damping: 0.82 });
      }
      this.followHeight(life);
    });
    life.onDestroy(() => {
      this.drive.stop();
      this.easing?.cancel();
    });

    let step: unknown;
    let filled: number | null = null;
    effect(() => {
      const next = this.step();
      if (step !== undefined && next !== step) this.easeHeight();
      step = next;
    });
    effect((onCleanup) => {
      const on = this.blocks()?.on ?? null;
      const grew = filled !== null && on !== null && on > filled;
      filled = on;
      if (!grew) return;
      this.drive.to(-14, { response: 0.3, damping: 0.6 });
      const back = setTimeout(() => this.drive.to(0, { response: 0.5, damping: 0.6 }), 180);
      onCleanup(() => clearTimeout(back));
    });
  }

  /** Fecha com a animação de saída, mesmo com `busy` ligado neste instante se `force`. */
  requestClose(force = false): void {
    this.sheet().requestClose(force);
  }

  private followHeight(life: DestroyRef): void {
    if (typeof ResizeObserver === 'undefined') return;
    const body = this.body().nativeElement;
    const observer = new ResizeObserver(() => {
      if (this.easing?.playState !== 'running') this.height = body.offsetHeight;
    });
    observer.observe(body);
    life.onDestroy(() => observer.disconnect());
  }

  /** Só no celular: na janela de duas colunas a altura não muda. */
  private easeHeight(): void {
    const from = this.height;
    untracked(() =>
      afterNextRender(
        () => {
          const body = this.body().nativeElement;
          if (!from || !body.animate || prefersReducedMotion() || matchMedia(SHEET_CENTERED).matches) return;
          this.easing?.cancel();
          const to = body.offsetHeight;
          this.height = to;
          if (to === from) return;
          this.easing = body.animate(
            [from, to].map((height) => ({ height: `${height}px`, overflowY: 'clip' })),
            { duration: HEIGHT_MS, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
          );
        },
        { injector: this.injector },
      ),
    );
  }
}
