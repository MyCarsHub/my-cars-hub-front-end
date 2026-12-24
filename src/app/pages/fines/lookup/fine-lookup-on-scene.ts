import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { SheetStack, StackedSheet } from '../../../components/core/bottom-sheet/sheet-stack.service';
import { Button } from '../../../components/core/button/button';
import { focusableIn } from '../../../components/core/overlay/focus-trap';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { LitCar } from '../../../components/vehicles/lit-car/lit-car';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { Spring, prefersReducedMotion } from '../../../utils/spring';
import { estimateVehicles } from './fine-lookup-pricing-copy';
import { scheduleName } from './fine-lookup-schedule';
import { monthName } from './fine-lookup-usage-copy';

/** De onde o carro e o cartão branco entram, em px. */
const FROM_PX = 420;
const CAR_AT_MS = 160;
const CARD_AT_MS = 230;
const LIGHT_AT_MS = 900;
const BLOCKS_AT_MS = 1000;
const BLOCK_MS = 90;
const MAX_TICKS = 24;

/**
 * "Busca ligada" (prancha `MultasLigarTela`, passo 3): a tela inteira azul que nasce do botão, a
 * data da próxima busca, o carro e o cartão branco com um bloco por veículo previsto. Tudo o que
 * está escrito veio na resposta do servidor. É um popup da pilha: Esc, Tab e a volta do foco são
 * dela.
 */
@Component({
  selector: 'app-fine-lookup-on-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, LitCar, UnitBlocks],
  template: `
    <section
      #layer
      popover="manual"
      class="scene bg-brand-blue text-on-brand-blue focus:outline-none"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      aria-labelledby="lookup-on-title"
      data-lookup-on-scene
    >
      <div class="words absolute" id="lookup-on-title">
        <p class="enter-up text-xl leading-6.5" style="--enter-at: 180ms">{{ title() }}</p>
        @if (date(); as d) {
          <p class="enter-up date flex flex-wrap items-baseline tabular-nums" style="--enter-at: 250ms" data-lookup-first>
            <span>{{ d.day }}</span> <small>{{ d.month }}</small>
          </p>
        }
      </div>
      <div #car class="car absolute"><app-lit-car [lit]="lit()" sizes="(min-width: 48rem) 900px, 474px" /></div>
      <div #card class="card absolute bg-white text-black">
        <p class="text-lg leading-6 font-bold">{{ plan() }}</p>
        @if (vehicles(); as n) {
          <p class="text-sm leading-5 tabular-nums">
            <span aria-hidden="true">{{ counted() }}</span><span class="sr-only">{{ n }}</span>
            {{ n === 1 ? 'veículo previsto na busca' : 'veículos previstos na busca' }}
          </p>
          <app-unit-blocks class="mt-4.5 mb-2 h-5.5" [total]="n" [on]="counted()" [stagger]="0" />
        } @else {
          <p class="mb-2 text-sm leading-5">Entra na busca o veículo alugado no mês.</p>
        }
        <p class="mb-4 text-sm leading-5.25 text-black/70">Mude ou desligue quando quiser, em Multas.</p>
        <button type="button" appButton="black" full data-lookup-done (click)="leave()">Pronto</button>
      </div>
    </section>
  `,
  styles: `
    .scene {
      position: fixed; inset: 0; z-index: 130; width: 100%; height: 100%; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; overflow: hidden; will-change: transform, clip-path;
    }
    .words { top: max(5.5rem, calc(env(safe-area-inset-top) + 2rem)); left: 1.5rem; right: 1rem; }
    .date { column-gap: 0.75rem; margin-left: -0.375rem; font-size: 9.375rem; line-height: 9.125rem; font-weight: 200; letter-spacing: -0.065em; }
    .date small { font-size: 1.75rem; line-height: 2.25rem; font-weight: 300; letter-spacing: -0.02em; }
    /* O carro encolhe com a altura da tela: no celular baixo não some atrás do cartão. */
    .car { --w: clamp(15rem, calc(100dvh - 23rem), 29.625rem); width: var(--w); top: 18.25rem; left: calc(50% - var(--w) * 0.479); }
    .card {
      left: 0.5rem; right: 0.5rem; bottom: max(0.5rem, env(safe-area-inset-bottom)); max-width: 26.25rem; margin-inline: auto;
      padding: 1.375rem 1.375rem 1.25rem; border-radius: 2.625rem; box-shadow: 0 -20px 60px rgb(20 40 110 / 0.28);
    }
    @media (min-width: 48rem) {
      .words { top: 4rem; left: 4rem; }
      .date { font-size: 13.75rem; line-height: 13.375rem; }
      .date small { font-size: 2.5rem; line-height: 3rem; }
      .car { --w: min(56.25rem, calc(100dvh - 17.5rem)); top: 20.625rem; left: calc(50% - var(--w) / 2); }
      .card { left: 0; right: 0; bottom: 3.5rem; width: 26.25rem; border-radius: 2.25rem; }
    }
    @media (min-width: 64rem) {
      .car { --w: min(53.75rem, 60vw); top: 7.5rem; left: auto; right: 1.25rem; }
      .card { left: 4rem; right: auto; bottom: 4rem; margin: 0; }
    }
  `,
})
export class FineLookupOnScene implements StackedSheet {
  /** A resposta do servidor depois de ligar. */
  readonly settings = input.required<FineLookupSettings>();
  readonly closed = output<void>();

  private readonly layerRef = viewChild.required<ElementRef<HTMLElement>>('layer');
  private readonly car = viewChild.required<ElementRef<HTMLElement>>('car');
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly stack = inject(SheetStack);

  protected readonly vehicles = computed(() => estimateVehicles(this.settings()) || null);
  protected readonly plan = computed(() => scheduleName(this.settings()));
  protected readonly counted = signal(0);
  protected readonly lit = signal(false);

  protected readonly title = computed(() => {
    const s = this.settings();
    if (!s.nextRunDate) return 'Busca ligada';
    // Quinzenal e semanal: quem ainda não foi conferido no mês pode entrar antes da data marcada.
    return s.effectiveFrequency === 'MONTHLY' ? 'Busca ligada. A primeira é em' : 'Busca ligada. A próxima marcada é em';
  });
  protected readonly date = computed(() => {
    const date = this.settings().nextRunDate;
    return date ? { day: date.slice(8, 10), month: `de ${monthName(date)}` } : null;
  });

  private readonly timers: ReturnType<typeof setTimeout>[] = [];
  private readonly springs: Spring[] = [];
  private leaveStack: (() => boolean) | null = null;
  private leaving = false;

  get layer(): HTMLElement {
    return this.layerRef().nativeElement;
  }

  get panel(): HTMLElement {
    return this.layer;
  }

  constructor() {
    afterNextRender(() => {
      this.leaveStack = this.stack.enter(this);
      this.layer.focus({ preventScroll: true });
      this.play();
    });
    inject(DestroyRef).onDestroy(() => {
      this.timers.forEach(clearTimeout);
      this.springs.forEach((spring) => spring.stop());
      this.leaveStack?.();
    });
  }

  controls(): HTMLElement[] {
    return focusableIn(this.layer);
  }

  requestClose(): void {
    this.leave();
  }

  recede(): void {
    // Nada abre por cima desta cena.
  }

  protected leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    const { layer } = this;
    if (prefersReducedMotion()) {
      this.closed.emit();
      return;
    }
    layer.toggleAttribute('inert', true);
    this.spring(0, (y) => (layer.style.transform = `translate3d(0, ${y}px, 0)`)).to(layer.offsetHeight + 40, {
      response: 0.45,
      onRest: () => this.closed.emit(),
    });
  }

  private play(): void {
    const vehicles = this.vehicles() ?? 0;
    if (prefersReducedMotion()) {
      this.counted.set(vehicles);
      return;
    }
    const { layer } = this;
    // O círculo cresce de onde o botão estava, até a ponta mais longe da tela.
    const reach = Math.hypot(layer.offsetWidth / 2, layer.offsetHeight * 0.86);
    this.spring(20, (r) => {
      layer.style.clipPath = r >= reach - 2 ? '' : `circle(${Math.max(0, r)}px at 50% 86%)`;
    }, 1).to(reach, { response: 0.75 });

    const car = this.slide(this.car().nativeElement, 'X');
    const card = this.slide(this.card().nativeElement, 'Y');
    this.after(CAR_AT_MS, () => car.to(0, { response: 0.8, damping: 0.84 }));
    this.after(CARD_AT_MS, () => card.to(0, { response: 0.55, damping: 0.8 }));
    this.after(LIGHT_AT_MS, () => this.lit.set(true));

    const ticks = Math.min(vehicles, MAX_TICKS);
    for (let i = 1; i <= ticks; i++) {
      this.after(BLOCKS_AT_MS + (i - 1) * BLOCK_MS, () => this.counted.set(Math.round((vehicles * i) / ticks)));
    }
  }

  private slide(element: HTMLElement, axis: 'X' | 'Y'): Spring {
    const spring = this.spring(FROM_PX, (px) => (element.style.transform = px ? `translate${axis}(${px}px)` : ''));
    spring.jump(FROM_PX);
    return spring;
  }

  private spring(from: number, draw: (value: number) => void, precision?: number): Spring {
    const spring = new Spring(from, draw, precision);
    spring.jump(from);
    this.springs.push(spring);
    return spring;
  }

  private after(ms: number, run: () => void): void {
    this.timers.push(setTimeout(run, ms));
  }
}
