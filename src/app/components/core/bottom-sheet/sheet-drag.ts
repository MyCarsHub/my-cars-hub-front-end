/** O dedo andou isto antes de virar arrasto: menos que isso ainda é toque. */
const SLOP_PX = 7;
/** Amostras que valem para a velocidade: só o fim do gesto conta. */
const SAMPLES = 6;
/** Parou de mexer há mais que isto antes de soltar: solta sem velocidade. */
const PAUSE_MS = 90;
const MIN_SAMPLE_S = 0.004;
/** O clique que o navegador manda depois do arrasto chega dentro deste tempo. */
const CLICK_AFTER_DRAG_MS = 30;

/** Quem já usa o gesto: o dedo ali não arrasta a folha. */
const TAKEN = 'input[type="range"], canvas, video, [data-no-drag]';
/** Daqui o arrasto começa sempre, para cima ou para baixo, também com o mouse. */
const HANDLE = '[data-sheet-handle]';

export interface DragHandlers {
  /** A folha aceita o dedo agora? */
  enabled(): boolean;
  grab(): void;
  /** Quanto o dedo andou desde que pegou, em px (para baixo é positivo). */
  pull(distance: number): void;
  /** Soltou, com a velocidade em px por segundo. */
  release(velocity: number): void;
}

interface Gesture {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly handle: boolean;
  readonly mouse: boolean;
  /** O que rola embaixo do dedo. Só no topo dele o dedo passa a arrastar a folha. */
  readonly scroller: HTMLElement | null;
  dragging: boolean;
  origin: number;
  readonly samples: { readonly at: number; readonly y: number }[];
}

/**
 * A folha segue o dedo. O conteúdo continua rolando: no corpo, o arrasto só começa para baixo e com
 * a rolagem no topo; na faixa de cima (`data-sheet-handle`) começa sempre. Devolve quem desliga.
 */
export function followFinger(panel: HTMLElement, handlers: DragHandlers): () => void {
  let gesture: Gesture | null = null;
  let swallowClick = false;

  const mayDrag = (g: Gesture, dx: number, dy: number): boolean =>
    Math.abs(dy) >= Math.abs(dx) &&
    (g.handle || (!g.mouse && dy > 0 && (g.scroller?.scrollTop ?? 0) <= 0));

  const down = (event: PointerEvent): void => {
    swallowClick = false;
    const target = event.target instanceof Element ? event.target : panel;
    // Um gesto que não virou arrasto pode ter terminado fora da folha (mouse): o novo toma o lugar.
    if (gesture?.dragging || event.button || !handlers.enabled() || target.closest(TAKEN)) return;
    gesture = null;
    const scroller = scrollerUnder(target, panel);
    if (scroller === 'taken') return;
    gesture = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      handle: target.closest(HANDLE) !== null,
      mouse: event.pointerType === 'mouse',
      scroller,
      dragging: false,
      origin: 0,
      samples: [],
    };
  };

  const move = (event: PointerEvent): void => {
    const g = gesture;
    if (!g || event.pointerId !== g.id) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP_PX) return;
      if (!mayDrag(g, dx, dy) || !handlers.enabled()) {
        gesture = null;
        return;
      }
      g.dragging = true;
      g.origin = dy;
      swallowClick = true;
      panel.setPointerCapture?.(g.id);
      handlers.grab();
    }
    g.samples.push({ at: event.timeStamp, y: dy });
    if (g.samples.length > SAMPLES) g.samples.shift();
    handlers.pull(dy - g.origin);
  };

  const up = (event: PointerEvent): void => {
    const g = gesture;
    if (!g || event.pointerId !== g.id) return;
    gesture = null;
    if (!g.dragging) return;
    handlers.release(releaseVelocity(g, event.timeStamp));
    setTimeout(() => (swallowClick = false), CLICK_AFTER_DRAG_MS);
  };

  /** Sem isto o navegador fica com o gesto (rola, ou puxa a página) e o arrasto morre no começo. */
  const touchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (!gesture || !touch || event.touches.length > 1 || !event.cancelable) return;
    if (gesture.dragging || mayDrag(gesture, touch.clientX - gesture.x, touch.clientY - gesture.y)) {
      event.preventDefault();
    }
  };

  const click = (event: Event): void => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  panel.addEventListener('pointerdown', down);
  panel.addEventListener('pointermove', move);
  panel.addEventListener('pointerup', up);
  panel.addEventListener('pointercancel', up);
  panel.addEventListener('touchmove', touchMove, { passive: false });
  panel.addEventListener('click', click, { capture: true });
  return () => {
    panel.removeEventListener('pointerdown', down);
    panel.removeEventListener('pointermove', move);
    panel.removeEventListener('pointerup', up);
    panel.removeEventListener('pointercancel', up);
    panel.removeEventListener('touchmove', touchMove);
    panel.removeEventListener('click', click, { capture: true });
  };
}

function releaseVelocity(g: Gesture, now: number): number {
  const first = g.samples[0];
  const last = g.samples[g.samples.length - 1];
  const seconds = (last.at - first.at) / 1000;
  if (seconds < MIN_SAMPLE_S || now - last.at > PAUSE_MS) return 0;
  return (last.y - first.y) / seconds;
}

/** O primeiro que rola na vertical entre `target` e `panel`; `taken` se alguém ali é dono do dedo. */
function scrollerUnder(target: Element, panel: HTMLElement): HTMLElement | 'taken' | null {
  const view = panel.ownerDocument.defaultView;
  for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.matches(HANDLE)) continue;
    const style = view?.getComputedStyle(el);
    if (style?.touchAction === 'none') return 'taken';
    const scrolls = style?.overflowY === 'auto' || style?.overflowY === 'scroll';
    if (scrolls && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return null;
}
