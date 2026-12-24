import { Spring, SpringMove } from '../../../utils/spring';
import { followFinger } from './sheet-drag';
import { SHEET_CENTERED } from './sheet-look';

const SHEET_IN: SpringMove = { response: 0.46, damping: 0.86 };
const SHEET_OUT: SpringMove = { response: 0.4, damping: 1 };
const SHEET_BACK: SpringMove = { response: 0.42, damping: 0.84 };
/** Rápida: a cor da cena começa a descer junto. */
const APPEAR_IN: SpringMove = { response: 0.22, damping: 1 };
const DIALOG_IN: SpringMove = { response: 0.36, damping: 0.8 };
const DIALOG_OUT: SpringMove = { response: 0.24, damping: 1 };
/** A mola anda de 0 (aberta) a 1 (fora da tela): 0,0005 de uma folha é menos de meio pixel. */
const PRECISION = 0.0005;

/** Quanto a página escurece atrás. */
const SHEET_VEIL = 0.62;
const DIALOG_VEIL = 0.55;
const DIALOG_FROM_SCALE = 0.93;
const DIALOG_FROM_PX = 26;
/** O diálogo já está inteiro antes de a mola chegar. */
const DIALOG_FADE = 1.7;

/** A folha sai da própria altura mais isto: leva junto a margem e a sombra. */
const EXTRA_TRAVEL_PX = 36;
/** Solta na descida: fecha se, seguindo mais este tempo, passaria do meio do caminho. */
const PROJECTION_S = 0.16;
const FLICK_PX_S = 900;
/** Para onde o elástico tende: puxar mais não passa disto. */
const ELASTIC_LIMIT_PX = 300;
const ELASTIC_GRIP = 0.55;

/** Uma folha com outra por cima recua, como no iOS. */
const UNDER_SCALE = 0.05;
const UNDER_PX = 10;

/** Aba escondida não tem quadros: a saída termina mesmo assim. */
const LEAVE_LIMIT_MS = 700;

export interface SheetMotionParts {
  readonly panel: HTMLElement;
  readonly veil: HTMLElement;
  /** O alerta: cresce no centro também no celular, e o dedo não o arrasta. */
  readonly alwaysCentered: boolean;
  /** No celular a folha aparece onde fica, sem subir: quem se move é a cena dentro dela. */
  readonly inPlace?: boolean;
  /** Uma ação está em voo: o dedo sente o elástico, mas a folha não fecha. */
  locked(): boolean;
  /** O quanto da folha está na tela, de 0 a 1. */
  progress(shown: number): void;
  /** O dedo soltou para fechar, com esta velocidade em px por segundo. */
  flung(velocity: number): void;
}

/**
 * O movimento de UM popup do visual novo: sobe em mola, segue o dedo, volta com a velocidade que
 * tinha e, a partir do computador, vira um diálogo que cresce no centro. Só `transform` e
 * `opacity`. Movimento reduzido: aparece e some no lugar (a própria `Spring` cuida disso).
 */
export class SheetMotion {
  private readonly hidden = new Spring(1, () => this.paint(), PRECISION);
  private readonly wide: MediaQueryList | null;
  private centered = false;
  /** A entrada `inPlace` está no meio: a mola é a opacidade, não a altura. */
  private appearing = false;
  private height = 0;
  private under = 0;
  private grabbedAt = 0;
  private gone: (() => void) | null = null;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private readonly stopFollowing: () => void;

  constructor(private readonly parts: SheetMotionParts) {
    this.wide = parts.panel.ownerDocument.defaultView?.matchMedia?.(SHEET_CENTERED) ?? null;
    this.stopFollowing = followFinger(parts.panel, {
      enabled: () => !this.gone && !this.isCentered,
      grab: () => this.grab(),
      pull: (distance) => this.pull(distance),
      release: (velocity) => this.release(velocity),
    });
  }

  /** Já esteve na tela com tamanho? Sem isso (jsdom, aba nunca pintada) não há o que animar. */
  get drawn(): boolean {
    return this.height > 0;
  }

  enter(): void {
    this.measure();
    this.appearing = !!this.parts.inPlace && !this.centered;
    this.hidden.jump(1);
    if (this.appearing) {
      this.hidden.to(0, { ...APPEAR_IN, onRest: () => (this.appearing = false) });
      return;
    }
    this.hidden.to(0, this.centered ? DIALOG_IN : SHEET_IN);
  }

  /** Quem usa recusou o fechamento: volta de onde estiver. */
  comeBack(): void {
    this.gone = null;
    clearTimeout(this.limit);
    this.hidden.to(0, this.centered ? DIALOG_IN : SHEET_BACK);
  }

  /** Sai da tela e avisa UMA vez. Chamada de novo no meio do caminho, só troca quem é avisado. */
  leave(gone: () => void, velocity?: number): void {
    this.settleIn();
    const already = this.gone !== null;
    this.gone = gone;
    if (already) return;
    if (this.hidden.value === 0) this.measure();
    this.limit = setTimeout(() => this.finish(), LEAVE_LIMIT_MS);
    this.hidden.to(1, {
      ...(this.centered ? DIALOG_OUT : SHEET_OUT),
      velocity: velocity === undefined ? undefined : velocity / this.travel,
      onRest: () => this.finish(),
    });
  }

  /** Outra folha abriu por cima (1) ou foi embora (0). */
  recede(amount: number): void {
    if (amount === this.under) return;
    this.under = amount;
    this.paint();
  }

  destroy(): void {
    clearTimeout(this.limit);
    this.gone = null;
    this.hidden.stop();
    this.stopFollowing();
  }

  private get isCentered(): boolean {
    return this.parts.alwaysCentered || (this.wide?.matches ?? false);
  }

  private get travel(): number {
    return this.height + EXTRA_TRAVEL_PX;
  }

  private measure(): void {
    this.centered = this.isCentered;
    this.height = this.parts.panel.offsetHeight;
  }

  private finish(): void {
    const gone = this.gone;
    this.gone = null;
    clearTimeout(this.limit);
    this.hidden.stop();
    gone?.();
  }

  /** O dedo ou o Fechar chegaram com a folha ainda aparecendo: ela sai de onde está, inteira. */
  private settleIn(): void {
    if (!this.appearing) return;
    this.appearing = false;
    this.hidden.jump(0);
  }

  private grab(): void {
    this.settleIn();
    if (this.hidden.value === 0) this.measure();
    this.grabbedAt = this.hidden.value * this.travel;
    this.hidden.stop();
  }

  private pull(distance: number): void {
    const y = this.grabbedAt + distance;
    const resisted = y < 0 ? -elastic(-y) : this.parts.locked() ? elastic(y) : y;
    this.hidden.jump(resisted / this.travel);
  }

  private release(velocity: number): void {
    const y = this.hidden.value * this.travel;
    const closes = velocity > FLICK_PX_S || y + velocity * PROJECTION_S > this.travel / 2;
    if (closes && !this.parts.locked()) {
      this.parts.flung(velocity);
      return;
    }
    this.hidden.to(0, { ...SHEET_BACK, velocity: velocity / this.travel });
  }

  private paint(): void {
    const { panel, veil } = this.parts;
    const away = this.hidden.value;
    const y = away * this.travel;
    const shown = clamp(this.centered || this.appearing || !this.height ? 1 - away : 1 - y / this.height);
    const moves: string[] = [];
    if (this.under > 0) {
      moves.push(`translateY(${-UNDER_PX * this.under}px) scale(${1 - UNDER_SCALE * this.under})`);
    }
    if (away !== 0 && !this.appearing) {
      moves.push(
        this.centered
          ? `translateY(${away * DIALOG_FROM_PX}px) scale(${1 - away * (1 - DIALOG_FROM_SCALE)})`
          : `translate3d(0, ${y}px, 0)`,
      );
    }
    // Parada, a folha não tem `transform`: um menu `fixed` dentro dela continua medindo pela tela.
    panel.style.transform = moves.join(' ');
    panel.style.willChange = moves.length ? 'transform' : '';
    panel.style.opacity = (this.centered || this.appearing) && away > 0 ? `${clamp((1 - away) * DIALOG_FADE)}` : '';
    veil.style.opacity = `${shown * (this.centered ? DIALOG_VEIL : SHEET_VEIL)}`;
    this.parts.progress(shown);
    // Passou da borda: ninguém vê o resto da mola, então não se espera por ela.
    if (this.gone && !this.centered && y >= this.height) this.finish();
  }
}

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** Elástico do iOS: o começo acompanha o dedo, depois cada pixel custa mais. */
const elastic = (pull: number): number =>
  (1 - 1 / ((pull * ELASTIC_GRIP) / ELASTIC_LIMIT_PX + 1)) * ELASTIC_LIMIT_PX;
