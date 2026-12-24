/** Onde cada passo fecha, em %. Com três passos são os marcos do desenho (`FolhaEnviando`). */
const MILESTONES: Readonly<Record<number, readonly number[]>> = {
  1: [100],
  2: [46, 100],
  3: [30, 64, 100],
};

/** A folha chega antes de o número andar. */
const RISE_MS = 300;
/** Os passos que não são o último têm tempo próprio; o último é do servidor. */
const STEP_MS: readonly number[] = [480, 600];
/** Entre um passo e o outro: o certo se desenha. */
const GAP_MS = 60;
/** Sem resposta, o número tende para cá e não passa. */
const WAIT_AT = 91;
/** Quanto a espera freia: a distância que falta cai a um terço a cada tanto. */
const WAIT_TAU_MS = 700;
/** Tão perto de `WAIT_AT` que o número já parou. */
const STILL = 1;
/** O trecho final, depois da resposta: mais longe, mais tempo. */
const FINISH_MS_PER_POINT = 14;
const FINISH_MIN_MS = 480;
const FINISH_MAX_MS = 900;
/** O 100% e o último certo ficam na tela um instante. */
const HOLD_MS = 380;

type Phase = 'rise' | 'step' | 'gap' | 'wait' | 'finish' | 'hold' | 'over';

/**
 * O andamento de "Criando o aluguel". O servidor cria tudo em uma chamada e não diz quanto falta,
 * então o número é da animação: anda rápido, freia perto de 90 e espera. Só passa daí, e só fecha
 * o último passo, depois da resposta. Sem relógio próprio: quem usa conta o tempo.
 */
export class SendingRun {
  /** Quantos passos já têm o certo. */
  finished = 0;
  exact = 0;

  private readonly milestones: readonly number[];
  private phase: Phase = 'rise';
  private clock = 0;
  private from = 0;
  private startSpeed = 0;
  private finishMs = 0;

  constructor(private readonly steps: number) {
    this.milestones = MILESTONES[steps] ?? MILESTONES[3];
  }

  /** O número da tela: 100 é só o fim de verdade. */
  get percent(): number {
    return this.finished === this.steps ? 100 : Math.min(99, Math.round(this.exact));
  }

  get over(): boolean {
    return this.phase === 'over';
  }

  /** O número parou à espera da resposta. */
  get waiting(): boolean {
    return this.phase === 'wait' && WAIT_AT - this.exact < STILL;
  }

  /** Quanto do passo já andou, de 0 a 1. */
  ring(step: number): number {
    const start = this.start(step);
    const share = (this.exact - start) / (this.milestones[step] - start);
    return Math.max(0, Math.min(1, share));
  }

  /** O próximo passo já anda? O primeiro só depois de a folha chegar. */
  active(step: number): boolean {
    return step === this.finished && this.phase !== 'rise';
  }

  advance(ms: number, answered: boolean): void {
    this.clock += ms;
    switch (this.phase) {
      case 'rise':
        if (this.clock >= RISE_MS) this.begin();
        break;
      case 'step': {
        const share = Math.min(1, this.clock / STEP_MS[this.finished]);
        const end = this.milestones[this.finished];
        this.exact = this.from + (end - this.from) * easeInOut(share);
        if (share === 1) this.close('gap');
        break;
      }
      case 'gap':
        if (this.clock >= GAP_MS) this.begin();
        break;
      case 'wait':
        if (answered) {
          this.finish((WAIT_AT - this.exact) / WAIT_TAU_MS);
          break;
        }
        this.exact = WAIT_AT - (WAIT_AT - this.from) * Math.exp(-this.clock / WAIT_TAU_MS);
        break;
      case 'finish': {
        const share = Math.min(1, this.clock / this.finishMs);
        this.exact = arrive(this.from, 100, this.startSpeed, share);
        if (share === 1) this.close('hold');
        break;
      }
      case 'hold':
        if (this.clock >= HOLD_MS) this.go('over');
        break;
    }
  }

  /** O toque leva direto ao resultado, mas só quando ele existe. */
  skip(answered: boolean): void {
    if (!answered) return;
    this.exact = 100;
    this.finished = this.steps;
    this.go('over');
  }

  /** Movimento reduzido: cada passo aparece pronto; o último, só com a resposta. */
  jump(answered: boolean): void {
    if (this.finished < this.steps - 1 || answered) {
      this.exact = this.milestones[this.finished];
      this.close(this.finished === this.steps - 1 ? 'hold' : 'gap');
    }
  }

  private start(step: number): number {
    return step === 0 ? 0 : this.milestones[step - 1];
  }

  private begin(): void {
    this.from = this.start(this.finished);
    this.go(this.finished < this.steps - 1 ? 'step' : 'wait');
  }

  private finish(speed: number): void {
    this.from = this.exact;
    const time = (100 - this.exact) * FINISH_MS_PER_POINT;
    this.finishMs = Math.max(FINISH_MIN_MS, Math.min(FINISH_MAX_MS, time));
    this.startSpeed = this.clock > 0 && this.exact > this.start(this.finished) ? speed * this.finishMs : 0;
    this.go('finish');
  }

  private close(next: Phase): void {
    this.exact = this.milestones[this.finished];
    this.finished++;
    this.go(next);
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.clock = 0;
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
}

/** De `from` a `to`, saindo com a velocidade que já tinha e parando com suavidade (Hermite). */
function arrive(from: number, to: number, speed: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * from + (t3 - 2 * t2 + t) * speed + (3 * t2 - 2 * t3) * to;
}
