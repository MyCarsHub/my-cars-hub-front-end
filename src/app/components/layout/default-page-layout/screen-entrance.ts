import { DestroyRef, Directive, ElementRef, afterNextRender, inject, untracked } from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { prefersReducedMotion } from '../../../utils/spring';

/** Um cartão do visual novo, com ou sem o componente dele, e uma linha de lista. */
const CARDS = '.rounded-card, .rc-card, .rounded-2xl.bg-surface, .rounded-3xl.bg-surface';
const ROWS = 'article, tbody > tr, ul > li, ol > li';
/** Quem já tem entrada própria, e o que não é da tela: o esqueleto, um popup e as linhas dele. */
const NOT_OURS =
  '.enter-up, .dash-enter, app-detail-loading, .animate-pulse, [popover], [role=dialog], [role=menu], [role=listbox]';

/** Depois disto a tela já entrou, com ou sem todos os dados. */
const OPEN_MS = 6000;
const STEP_MS = 40;
const LAST_STEP = 8;
/** Medir custa: o resto está abaixo da dobra. */
const MEASURED = 80;
const RISE: Keyframe[] = [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, {}];
/** `click` também: o leitor de tela aciona um botão sem toque nem tecla. */
const TOUCH = ['pointerdown', 'keydown', 'click'] as const;

/**
 * A entrada de uma tela no visual novo (`sobe`, das pranchas Luxo): cartões e linhas sobem em
 * cascata, de cima para baixo, na ordem em que aparecem. Mora no `app-default-page-layout`, então
 * nenhuma página liga nada.
 *
 * Cada peça toca UMA vez, quando entra na página. No primeiro toque ou tecla a entrada da tela
 * acabou: o que ainda sobe chega ao lugar na hora, antes de a página responder ao toque (um
 * `transform` no meio do caminho seguraria o menu `fixed` da linha), e o que um filtro, um período
 * ou uma atualização trouxer depois só aparece. Nada fica preso no elemento, e nenhum toque espera.
 */
@Directive({ selector: '[appScreenEntrance]' })
export class ScreenEntrance {
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly seen = new WeakSet<HTMLElement>();
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private rising: Animation[] = [];

  constructor() {
    if (!untracked(inject(UiNext).on)) return;
    afterNextRender(() => this.start());
    inject(DestroyRef).onDestroy(() => this.settle());
  }

  private start(): void {
    const { root } = this;
    if (prefersReducedMotion() || !root.animate || typeof MutationObserver === 'undefined') return;
    // Responde antes do quadro ser pintado: a peça nova nunca aparece parada e depois pula.
    this.observer = new MutationObserver((changes) => this.play(added(changes)));
    this.observer.observe(root, { childList: true, subtree: true });
    this.timer = setTimeout(this.settle, OPEN_MS);
    for (const type of TOUCH) {
      root.ownerDocument.addEventListener(type, this.settle, { capture: true, passive: true });
    }
    this.play([root]);
  }

  private readonly settle = (): void => {
    if (!this.observer) return;
    this.observer.disconnect();
    this.observer = null;
    clearTimeout(this.timer);
    for (const type of TOUCH) {
      this.root.ownerDocument.removeEventListener(type, this.settle, { capture: true });
    }
    for (const rise of this.rising) rise.finish();
    this.rising = [];
    // As listas que têm entrada em CSS também param de repetir (`styles.css`).
    this.root.dataset['settled'] = '';
  };

  private play(roots: readonly HTMLElement[]): void {
    const bottom = this.root.ownerDocument.defaultView?.innerHeight ?? 0;
    const pieces = this.pieces(roots)
      .map((el) => ({ el, at: el.getBoundingClientRect() }))
      .filter(({ at }) => at.height > 0 && at.top < bottom && at.bottom > 0)
      .sort((a, b) => a.at.top - b.at.top || a.at.left - b.at.left);
    // Cada coluna desce no próprio ritmo, um passo depois da coluna à esquerda.
    const columns = [...new Set(pieces.map(({ at }) => at.left))].sort((a, b) => a - b);
    pieces.forEach(({ el, at }, order) => {
      const above = pieces.slice(0, order).filter((piece) => piece.at.left === at.left).length;
      const index = columns.indexOf(at.left) + above;
      this.rising.push(
        el.animate(RISE, {
          duration: 340,
          delay: Math.min(index, LAST_STEP) * STEP_MS,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        }),
      );
    });
  }

  private pieces(roots: readonly HTMLElement[]): HTMLElement[] {
    const found = new Set<HTMLElement>();
    for (const kind of [CARDS, ROWS]) {
      for (const root of roots) {
        const inside = Array.from(root.querySelectorAll<HTMLElement>(kind));
        for (const el of root.matches(kind) ? [root, ...inside] : inside) {
          if (found.size >= MEASURED || this.seen.has(el)) continue;
          this.seen.add(el);
          // Cartão dentro de cartão, linha dentro de linha: quem se move é o de fora.
          const outer = el.parentElement?.closest(kind);
          if (el.closest(NOT_OURS) || (outer && this.root.contains(outer))) continue;
          found.add(el);
        }
      }
    }
    return [...found];
  }
}

function added(changes: readonly MutationRecord[]): HTMLElement[] {
  return changes
    .flatMap((change) => Array.from(change.addedNodes))
    .filter((node): node is HTMLElement => node instanceof HTMLElement && node.isConnected);
}
