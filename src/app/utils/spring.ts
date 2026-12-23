/**
 * Mola dos popups e da barra do celular: um número que vai até um alvo como no iOS.
 *
 * Duas coisas a separam de uma transição CSS: pode ser interrompida a qualquer quadro e, quando
 * é, guarda a velocidade. É o que deixa o dedo pegar uma folha no meio do caminho e soltá-la
 * sem tranco.
 *
 * ```ts
 * private readonly y = new Spring(0, (y) => (panel.style.transform = `translateY(${y}px)`));
 * this.y.to(0);                                   // abre
 * this.y.to(height, { velocity, onRest: close }); // solta com a velocidade do dedo
 * ```
 *
 * Com movimento reduzido, ou sem `window` (servidor), `to` pula direto para o alvo e chama
 * `onRest` na hora. Quem cria a mola chama `stop()` ao ser destruído.
 */
export interface SpringMove {
  /** Segundos de resposta: menor é mais rápida. */
  response?: number;
  /** 1 chega sem passar do alvo; abaixo de 1 passa um pouco e volta. */
  damping?: number;
  /** Velocidade de saída, em unidades por segundo. Sem ela, vale a que a mola já tem. */
  velocity?: number;
  /** Parou NESTE alvo. Não roda se antes disso vier outro `to`, um `jump` ou um `stop`. */
  onRest?: () => void;
}

const DEFAULT_RESPONSE_S = 0.42;
const CRITICAL_DAMPING = 1;
/** Perto o bastante do alvo, em unidades do valor. O padrão é para pixels. */
const DEFAULT_PRECISION = 0.25;
/** Lenta o bastante para parar: esta quantidade de `precision` por segundo. */
const REST_SPEED_RATIO = 14;
/** Passo da integração: pequeno para a mola dura não explodir num quadro longo. */
const MAX_STEP_S = 0.004;
/** Aba que ficou parada volta de onde estava, em vez de dar um salto. */
const MAX_FRAME_S = 0.034;
const MIN_FRAME_S = 0.001;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

export class Spring {
  /** Um relógio só para todas as molas vivas: a folha e o fundo dela andam no mesmo quadro. */
  private static readonly moving = new Set<Spring>();
  private static frame: number | null = null;
  private static lastFrameAt = 0;

  private position: number;
  private speed = 0;
  private goal: number;
  private stiffness = 0;
  private friction = 0;
  private onRest: (() => void) | undefined;
  /** Conta as ordens (`to`, `jump`, `stop`): diz se `onUpdate` deu uma nova enquanto rodava. */
  private orders = 0;

  constructor(
    initial: number,
    private readonly onUpdate: (value: number) => void,
    private readonly precision = DEFAULT_PRECISION,
  ) {
    this.position = initial;
    this.goal = initial;
  }

  get value(): number {
    return this.position;
  }

  get velocity(): number {
    return this.speed;
  }

  get target(): number {
    return this.goal;
  }

  /** Vai até `target`, saindo de onde está e com a velocidade que tem. */
  to(target: number, move: SpringMove = {}): void {
    if (typeof window === 'undefined' || !window.requestAnimationFrame || prefersReducedMotion()) {
      this.settle(target, move.onRest);
      return;
    }
    this.orders++;
    const angular = (2 * Math.PI) / (move.response ?? DEFAULT_RESPONSE_S);
    this.goal = target;
    this.stiffness = angular ** 2;
    this.friction = 2 * (move.damping ?? CRITICAL_DAMPING) * angular;
    this.speed = move.velocity ?? this.speed;
    this.onRest = move.onRest;
    Spring.moving.add(this);
    Spring.wake();
  }

  /** Põe em `value` sem animar (o dedo está arrastando). */
  jump(value: number): void {
    this.settle(value);
  }

  /** Congela onde está (o dedo pegou, ou o dono foi destruído). */
  stop(): void {
    this.orders++;
    Spring.moving.delete(this);
    this.speed = 0;
    this.goal = this.position;
    this.onRest = undefined;
    Spring.sleep();
  }

  /** Para em `value` e avisa, a não ser que o próprio `onUpdate` já tenha mandado para outro lugar. */
  private settle(value: number, onRest?: () => void): void {
    this.stop();
    this.position = value;
    this.goal = value;
    const order = this.orders;
    this.onUpdate(value);
    if (this.orders === order) onRest?.();
  }

  private static wake(): void {
    if (Spring.frame !== null) return;
    Spring.lastFrameAt = performance.now();
    Spring.frame = window.requestAnimationFrame(Spring.tick);
  }

  /** Sem mola viva, devolve o quadro já pedido: um que nunca chega prenderia o relógio de todas. */
  private static sleep(): void {
    if (Spring.frame === null || Spring.moving.size > 0) return;
    window.cancelAnimationFrame(Spring.frame);
    Spring.frame = null;
  }

  private static readonly tick = (now: number): void => {
    const elapsed = (now - Spring.lastFrameAt) / 1000;
    const seconds = Math.min(MAX_FRAME_S, Math.max(MIN_FRAME_S, elapsed));
    Spring.lastFrameAt = now;
    Spring.frame = null;
    for (const spring of [...Spring.moving]) {
      // Uma mola pode ter parado a outra neste mesmo quadro (fechar a folha solta o fundo).
      if (!Spring.moving.has(spring)) continue;
      try {
        spring.advance(seconds);
      } catch (error) {
        // O relógio é de todas: quem quebrou sai, as outras seguem. O erro sobe sozinho, para o
        // tratador global registrar como qualquer outro.
        spring.stop();
        queueMicrotask(() => {
          throw error;
        });
      }
    }
    if (Spring.moving.size > 0 && Spring.frame === null) {
      Spring.frame = window.requestAnimationFrame(Spring.tick);
    }
  };

  private advance(seconds: number): void {
    const steps = Math.ceil(seconds / MAX_STEP_S);
    const step = seconds / steps;
    for (let i = 0; i < steps; i++) {
      const pull = -this.stiffness * (this.position - this.goal) - this.friction * this.speed;
      this.speed += pull * step;
      this.position += this.speed * step;
    }
    const arrived =
      Math.abs(this.position - this.goal) < this.precision &&
      Math.abs(this.speed) < this.precision * REST_SPEED_RATIO;
    if (!arrived) {
      this.onUpdate(this.position);
      return;
    }
    this.settle(this.goal, this.onRest);
  }
}
