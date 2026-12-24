import { Spring, prefersReducedMotion } from '../../../utils/spring';
import { followFinger } from '../bottom-sheet/sheet-drag';

/** Pranchas `FolhaAcoes`: a foto sai da linha, a tinta chega antes dela, e tudo volta. */
const FLY_IN = { response: 0.5, damping: 0.8 };
const FLY_OUT = { response: 0.42, damping: 0.86 };
const TINT = { response: 0.4, damping: 1 };
const PULL_BACK = { response: 0.42, damping: 0.78 };
const PRECISION = 0.002;

const PART_IN = { duration: 350, delay: 90, step: 32, from: 26 };
const PART_OUT_MS = 170;
const EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';

/** Puxada até aqui a capa já encolheu e clareou tudo o que ia. */
const PULL_FULL_PX = 420;
const PULL_CLOSE_PX = 150;
const PROJECTION_S = 0.15;
const ELASTIC_LIMIT_PX = 70;
/** Aba escondida não tem quadros: a saída termina mesmo assim. */
const LEAVE_LIMIT_MS = 900;

/** As partes de um menu com capa entram uma a uma, de baixo. */
export function enterParts(parts: readonly HTMLElement[], delay = 0): void {
  if (prefersReducedMotion()) return;
  parts.forEach((part, i) =>
    part.animate?.(
      [
        { opacity: 0, transform: `translateY(${PART_IN.from}px)` },
        // Até o estado de cada uma: a que ainda espera um dado (`data-round` sem papel) segue apagada.
        {},
      ],
      {
        duration: PART_IN.duration,
        delay: delay + i * PART_IN.step,
        easing: EASE,
        fill: 'backwards',
      },
    ),
  );
}

export interface CoverParts {
  readonly panel: HTMLElement;
  readonly tint: HTMLElement;
  /** O quadro da foto grande; o filho dele é o que se recorta. */
  readonly photo: HTMLElement;
  /** A foto na linha. Sem ela (rolou para fora, a lista mudou) a capa só aparece e some. */
  thumb(): HTMLElement | null;
  /** O que entra depois da foto, na ordem. */
  parts(): readonly HTMLElement[];
  /** O quanto da capa está na tela, de 0 a 1. */
  progress(shown: number): void;
  flung(): void;
}

interface Flight {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly cutX: number;
  readonly cutY: number;
  readonly fromRadius: number;
  readonly toRadius: number;
}

/**
 * O movimento da capa de um menu no celular: a foto cresce a partir da linha, a cor dela toma a tela
 * e os itens entram um a um; o dedo puxa para baixo e ela volta para a linha. Só `transform`,
 * `opacity` e `clip-path`. Movimento reduzido: aparece e some pronta (a própria `Spring` cuida).
 */
export class CoverMotion {
  private readonly fly = new Spring(0, () => this.paint(), PRECISION);
  private readonly tint = new Spring(0, () => this.paint(), PRECISION);
  private readonly pull = new Spring(0, () => this.paint());
  private flight: Flight | null = null;
  private hiddenThumb: HTMLElement | null = null;
  private grabbedAt = 0;
  private gone: (() => void) | null = null;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private readonly stopFollowing: () => void;

  constructor(private readonly cover: CoverParts) {
    this.stopFollowing = followFinger(cover.panel, {
      enabled: () => !this.gone,
      grab: () => {
        this.grabbedAt = this.pull.value;
        this.pull.stop();
      },
      pull: (distance) => {
        const y = this.grabbedAt + distance;
        this.pull.jump(y < 0 ? -elastic(-y) : y);
      },
      release: (velocity) => {
        if (this.pull.value + velocity * PROJECTION_S > PULL_CLOSE_PX) this.cover.flung();
        else this.pull.to(0, { ...PULL_BACK, velocity });
      },
    });
  }

  /** Já esteve na tela com tamanho? Sem isso (jsdom, aba nunca pintada) não há o que animar. */
  get drawn(): boolean {
    return this.cover.photo.offsetWidth > 0;
  }

  enter(): void {
    this.flight = this.measure();
    this.fly.jump(0);
    this.tint.jump(0);
    this.hideThumb();
    this.fly.to(1, { ...FLY_IN, onRest: () => this.paint() });
    this.tint.to(1, TINT);
    enterParts(this.cover.parts(), PART_IN.delay);
  }

  /** Volta para a linha e avisa UMA vez. Chamada de novo no caminho, só troca quem é avisado. */
  leave(gone: () => void): void {
    const already = this.gone !== null;
    this.gone = gone;
    if (already) return;
    // A página está encolhida atrás: a linha se mede onde ela vai estar.
    this.cover.progress(0);
    this.showThumb();
    this.flight = this.measure();
    this.hideThumb();
    if (!prefersReducedMotion()) {
      const fading = this.flight ? this.cover.parts() : [...this.cover.parts(), this.cover.photo];
      for (const part of fading) {
        part.animate?.([{}, { opacity: 0, transform: 'translateY(20px)' }], {
          duration: PART_OUT_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
      }
    }
    this.limit = setTimeout(() => this.finish(), LEAVE_LIMIT_MS);
    this.tint.to(0, TINT);
    this.pull.to(0, FLY_OUT);
    this.fly.to(0, { ...FLY_OUT, onRest: () => this.finish() });
  }

  destroy(): void {
    clearTimeout(this.limit);
    this.gone = null;
    this.fly.stop();
    this.tint.stop();
    this.pull.stop();
    this.stopFollowing();
    this.showThumb();
  }

  private finish(): void {
    const gone = this.gone;
    this.gone = null;
    clearTimeout(this.limit);
    this.showThumb();
    gone?.();
  }

  /** De onde a foto sai: a da linha, no recorte dela. */
  private measure(): Flight | null {
    const { photo, panel } = this.cover;
    const from = this.cover.thumb()?.getBoundingClientRect();
    const moved = { photo: photo.style.transform, panel: panel.style.transform };
    photo.style.transform = '';
    panel.style.transform = '';
    const to = photo.getBoundingClientRect();
    photo.style.transform = moved.photo;
    panel.style.transform = moved.panel;
    if (!from?.width || !to.width) return null;
    const view = photo.ownerDocument.defaultView;
    if (from.bottom < 0 || from.top > (view?.innerHeight ?? Infinity)) return null;
    const scale = Math.max(from.width / to.width, from.height / to.height);
    return {
      x: from.left + from.width / 2 - (to.left + to.width / 2),
      y: from.top + from.height / 2 - (to.top + to.height / 2),
      scale,
      cutX: (to.width - from.width / scale) / 2,
      cutY: (to.height - from.height / scale) / 2,
      fromRadius: radiusOf(this.cover.thumb()),
      toRadius: radiusOf(photo),
    };
  }

  private hideThumb(): void {
    const thumb = this.flight ? this.cover.thumb() : null;
    if (!thumb) return;
    this.hiddenThumb = thumb;
    thumb.style.visibility = 'hidden';
  }

  private showThumb(): void {
    if (this.hiddenThumb) this.hiddenThumb.style.visibility = '';
    this.hiddenThumb = null;
  }

  private paint(): void {
    const { panel, photo, tint } = this.cover;
    const pulled = Math.max(0, Math.min(1, this.pull.value / PULL_FULL_PX));
    panel.style.transform = this.pull.value
      ? `translate3d(0, ${this.pull.value}px, 0) scale(${1 - 0.08 * pulled})`
      : '';
    const shown = Math.max(0, Math.min(1, this.tint.value));
    tint.style.opacity = `${shown * (1 - 0.22 * pulled)}`;
    if (!this.gone) this.cover.progress(shown);

    const picture = photo.firstElementChild;
    const away = 1 - this.fly.value;
    const f = this.flight;
    if (!f || !(picture instanceof HTMLElement)) return;
    if (away === 0) {
      photo.style.transform = '';
      picture.style.clipPath = '';
      return;
    }
    const scale = 1 + (f.scale - 1) * away;
    const radius = Math.max(0, f.toRadius + (f.fromRadius - f.toRadius) * away) / scale;
    photo.style.transform = `translate3d(${f.x * away}px, ${f.y * away}px, 0) scale(${scale})`;
    picture.style.clipPath = `inset(${f.cutY * away}px ${f.cutX * away}px round ${radius}px)`;
  }
}

const radiusOf = (el: HTMLElement | null): number =>
  el ? Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 : 0;

/** Elástico do iOS: o começo acompanha o dedo, depois cada pixel custa mais. */
const elastic = (pull: number): number =>
  (1 - 1 / ((pull * 0.55) / ELASTIC_LIMIT_PX + 1)) * ELASTIC_LIMIT_PX;
