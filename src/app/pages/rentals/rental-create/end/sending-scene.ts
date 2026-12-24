import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { CarImage } from '../../../../components/vehicles/car-image/car-image';
import { prefersReducedMotion } from '../../../../utils/spring';
import { SendingRun } from './sending-run';
import { SendingView } from './sending-view';

/** A cena sai por cima do resultado, que já está montado embaixo dela. Igual à classe `leaving`. */
const LEAVE_MS = 480;
/** Aba que ficou parada volta de onde estava. */
const MAX_FRAME_MS = 100;
/** Movimento reduzido: o tempo de ler um passo antes do outro. */
const PLAIN_STEP_MS = 320;

/** Onde a frente e a traseira do carro ficam na imagem, em % da largura: a máscara anda entre elas. */
const CAR_EDGE = { front: 3, span: 1.08, feather: 11.5 } as const;

/**
 * "Criando o aluguel" (prancha `FolhaEnviando`): o palco azul, o carro 3D que se forma da frente
 * para trás junto com o número, e a folha preta com os passos. O andamento é do `SendingRun`.
 *
 * Mora no topo da folha do resultado (`app-result-sheet`, slot `resultPending`). Quando termina,
 * avisa `finished`, o resultado entra por baixo e a cena se desfaz por cima; `gone` a tira dali.
 */
@Component({
  selector: 'app-sending-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage],
  host: { '[class.leaving]': 'leaving()', 'data-testid': 'sending-scene' },
  template: `
    <div class="wash absolute inset-0 bg-brand-blue"></div>

    <div class="stage" aria-hidden="true">
      <div class="car">
        <app-car-image class="ghost" tone="light" [priority]="true" sizes="556px" />
        <div class="form" data-testid="sending-car" [style.mask-image]="mask()" [style.-webkit-mask-image]="mask()">
          <app-car-image tone="light" [priority]="true" sizes="556px" />
        </div>
      </div>
    </div>

    <div class="dark floor bg-surface text-white">
      <span class="grab rounded-full bg-white md:hidden" aria-hidden="true"></span>
      <div class="words">
        <div class="count shrink-0">
          <p class="m-0 text-base text-pretty text-fg-muted">{{ view().label }}</p>
          <p class="number" aria-hidden="true">
            <span data-testid="sending-percent">{{ percent() }}</span><span class="unit text-3xl font-light">%</span>
          </p>
        </div>
        <ol class="m-0 flex min-w-0 grow list-none flex-col p-0">
          @for (step of steps(); track step.title) {
            <li class="step" data-testid="sending-step" [attr.data-done]="step.isDone">
              <span class="relative dial-box" aria-hidden="true">
                @if (!step.isDone) {
                  <svg class="dial" [class.idle]="step.isActive && waiting()" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
                    <circle cx="17" cy="17" r="15" class="track" />
                    @if (step.isActive) {
                      <circle cx="17" cy="17" r="15" pathLength="100" stroke-dasharray="100 120" [attr.stroke-dashoffset]="step.left" />
                    }
                  </svg>
                }
                @if (step.isDone) {
                  <svg class="done absolute inset-0 overflow-visible" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="17" cy="17" r="17" stroke="none" class="disc" />
                    <path d="M10.5 17.5l4.5 4.5 9-9.5" pathLength="100" class="tick" />
                  </svg>
                }
              </span>
              <span class="name leading-tight transition-colors duration-200" [class.text-fg-faint]="!step.isDone && !step.isActive">{{ step.title }}</span>
              <span class="note truncate text-base text-fg-muted">{{ step.note }}</span>
            </li>
          }
        </ol>
      </div>
    </div>

    @if (answered() && !leaving()) {
      <button type="button" class="absolute inset-0 z-10 cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-white focus-visible:ring-inset"
        aria-label="Ver o resultado" data-testid="sending-skip" (click)="skip()"></button>
    }
  `,
  styles: `
    :host {
      position: relative; isolation: isolate; display: flex; flex-direction: column; flex-grow: 1; overflow: hidden;
      color: var(--color-on-brand-blue);
      --leave: cubic-bezier(0.45, 0, 0.15, 1) both;
    }
    :host(.leaving) { position: absolute; inset: 0; z-index: 20; pointer-events: none; }

    .stage { position: relative; flex: 1 1 0; min-height: 13rem; container-type: inline-size; }
    /* O quadro do desenho: o carro passa um pouco das bordas e pousa logo acima da folha. */
    .car { position: absolute; left: 50%; width: 30.25rem; margin-left: -15.75rem; top: max(0rem, (100% - 15.125rem) * 0.38); will-change: transform; }
    .ghost { opacity: 0.24; filter: grayscale(1) brightness(1.5); }
    .form { position: absolute; inset: 0; }

    .floor {
      position: relative; min-height: 25.25rem; padding: 1.75rem 1.25rem max(1.5rem, env(safe-area-inset-bottom));
      border-radius: 2.375rem 2.375rem 0 0; box-shadow: 0 -14px 50px rgb(10 20 60 / 0.28);
    }
    .grab { position: absolute; top: 0.5rem; left: 50%; width: 2.375rem; height: 0.25rem; margin-left: -1.1875rem; opacity: 0.35; }
    .number { display: flex; align-items: flex-start; margin: 0.125rem 0 0.625rem -0.25rem; font-size: calc(2 * var(--text-5xl)); line-height: 1; font-weight: 200; letter-spacing: -0.06em; }
    .unit { margin: 0.375rem 0 0 0.375rem; letter-spacing: 0; }
    .dial-box { width: 2.125rem; height: 2.125rem; }
    .track { stroke: var(--color-surface-strong); }
    .name { font-size: var(--text-lg); }
    .note { max-width: 11ch; }
    .step { min-height: 3.25rem; display: grid; grid-template-columns: 2.125rem 1fr auto; align-items: center; gap: 0.75rem; }
    /* A folha está indo embora sem o aluguel criado: nenhum certo fica na tela. */
    :host-context([inert]) .done { opacity: 0; }
    .dial { position: absolute; inset: 0; transform: rotate(-90deg); }
    .disc { fill: var(--color-emerald-500); transform-origin: center; animation: disc 380ms cubic-bezier(0.3, 1.5, 0.5, 1) both; }
    .tick { stroke-dasharray: 100 120; animation: tick 260ms ease-out 130ms backwards; }

    @media (max-width: 23.4rem) { .name { font-size: var(--text-base); } }
    /* Na janela o carro já está no lugar em que o resultado o mostra: só desliza do meio até lá. */
    @media (min-width: 48rem) {
      /* A altura que o resultado tem: a janela não cresce quando ele entra. */
      :host { min-height: 38.375rem; }
      .stage { flex: none; height: 20.5rem; }
      .car { top: auto; bottom: 0; left: auto; right: -1.5rem; width: 28rem; margin: 0; transform: translate3d(calc(50% - 50cqw - 1.5rem), -1.5rem, 0); }
      .floor { display: flex; flex-grow: 1; align-items: center; min-height: 0; margin-top: -2.25rem; padding: 2.25rem; }
      .words { display: flex; align-items: center; flex-grow: 1; gap: 2.5rem; }
      .count { width: 15rem; }
      .step { min-height: 4rem; }
      .note { max-width: 16ch; }
    }
    @media (min-width: 64rem) {
      :host { min-height: 40rem; }
      .car { width: 34.75rem; }
    }

    @keyframes disc { from { transform: scale(0); } }
    @keyframes tick { from { stroke-dashoffset: 110; } }
    @keyframes idle { to { transform: rotate(270deg); } }
    @keyframes out { to { opacity: 0; } }
    @keyframes words-out { to { opacity: 0; transform: translate3d(0, -14px, 0); } }
    @keyframes floor-out { to { transform: translate3d(0, 100%, 0); } }
    @keyframes car-out { to { transform: translate3d(-125%, 0, 0); } }
    @keyframes car-park { to { transform: none; } }

    @media (prefers-reduced-motion: no-preference) {
      .dial.idle { animation: idle 1400ms linear infinite; }
      :host(.leaving) .wash { animation: out 300ms ease-out both; }
      :host(.leaving) .words { animation: words-out 180ms ease-out both; }
      :host(.leaving) .floor { animation: floor-out 360ms var(--leave); }
      :host(.leaving) .car { animation: car-out 300ms cubic-bezier(0.5, 0, 0.9, 0.5) both; }
    }
    @media (prefers-reduced-motion: no-preference) and (min-width: 48rem) {
      :host(.leaving) .car { animation: car-park 440ms var(--leave); }
    }
    @media (prefers-reduced-motion: reduce) {
      .disc, .tick { animation: none; }
      :host(.leaving) { display: none; }
    }
  `,
})
export class SendingScene {
  readonly view = input.required<SendingView>();
  /** O servidor disse sim. Antes disso não há 100%, nem o último certo, nem pular. */
  readonly answered = input(false);

  /** Uma vez: já se pode mostrar o resultado. */
  readonly finished = output<void>();
  /** A cena já não está mais na frente do resultado. */
  readonly gone = output<void>();

  protected readonly leaving = signal(false);
  private readonly plain = prefersReducedMotion();
  /** Só a quantidade de passos: a resposta troca os textos, e o andamento não pode recomeçar. */
  private readonly count = computed(() => this.view().steps.length);
  private readonly run = computed(() => new SendingRun(this.count()));
  /** Conta os quadros: o andamento muda por dentro, e é isto que manda redesenhar. */
  private readonly drawn = signal(0);

  protected readonly percent = computed(() => this.look().percent);
  protected readonly waiting = computed(() => this.look().waiting);
  private readonly look = computed(() => {
    this.drawn();
    const run = this.run();
    return { percent: run.percent, exact: run.exact, waiting: run.waiting };
  });
  protected readonly mask = computed(() => {
    const { exact } = this.look();
    if (this.plain || exact >= 100) return null;
    const edge = CAR_EDGE.front + exact * CAR_EDGE.span;
    return `linear-gradient(100deg, black ${(edge - CAR_EDGE.feather).toFixed(2)}%, transparent ${edge.toFixed(2)}%)`;
  });
  protected readonly steps = computed(() => {
    this.look();
    const run = this.run();
    return this.view().steps.map((step, i) => {
      const isDone = i < run.finished;
      const isActive = run.active(i);
      return {
        title: step.title,
        isDone,
        isActive,
        left: 100 * (1 - run.ring(i)),
        note: isDone ? step.done : step.doing,
      };
    });
  });

  private stop: () => void = () => undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    afterNextRender(() => (this.plain ? this.tellPlainly() : this.play()));
  }

  protected skip(): void {
    this.run().skip(this.answered());
    this.redraw();
  }

  private play(): void {
    let last = performance.now();
    const frame = (now: number): void => {
      const ms = Math.min(MAX_FRAME_MS, Math.max(0, now - last));
      last = now;
      id = requestAnimationFrame(frame);
      this.run().advance(ms, this.answered());
      this.redraw();
    };
    let id = requestAnimationFrame(frame);
    this.stop = () => cancelAnimationFrame(id);
  }

  /** Movimento reduzido: o carro inteiro, e os passos aparecem prontos, um por vez. */
  private tellPlainly(): void {
    const id = setInterval(() => {
      const run = this.run();
      if (run.finished < this.count()) run.jump(this.answered());
      else run.advance(PLAIN_STEP_MS, true);
      this.redraw();
    }, PLAIN_STEP_MS);
    this.stop = () => clearInterval(id);
  }

  private redraw(): void {
    this.drawn.update((n) => n + 1);
    if (!this.run().over || this.leaving()) return;
    this.stop();
    this.leaving.set(true);
    const id = setTimeout(() => this.gone.emit(), this.plain ? 0 : LEAVE_MS);
    this.stop = () => clearTimeout(id);
    this.finished.emit();
  }
}
