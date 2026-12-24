import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input, untracked } from '@angular/core';

import { Router } from '@angular/router';

import { UiNext } from '../../../services/ui-next.service';
import { prefersReducedMotion } from '../../../utils/spring';
import { leaveAsGhost, putBack } from '../bottom-sheet/sheet-ghost';

/** `veil`: só o fundo, quando ele é irmão do popup. `toast`: o aviso com pulo no rodapé. */
export type PopupKind = 'popup' | 'veil' | 'toast';

interface Move {
  readonly enter: Keyframe;
  readonly leave: Keyframe;
  readonly enterMs: number;
  readonly leaveMs: number;
  readonly enterEase: string;
  readonly leaveEase: string;
}

const IOS = 'cubic-bezier(0.32, 0.72, 0, 1)';
const SINK = 'cubic-bezier(0.5, 0, 0.9, 0.4)';

/** Os `@keyframes` das pranchas Luxo: `folha`, `centro`, `balao`, `brinde` e `veu`, com a volta de cada um. */
const MOVES = {
  sheet: {
    enter: { transform: 'translateY(calc(100% + 24px))' },
    leave: { transform: 'translateY(calc(100% + 24px))' },
    enterMs: 340, leaveMs: 220, enterEase: IOS, leaveEase: SINK,
  },
  side: {
    enter: { transform: 'translateX(100%)' },
    leave: { transform: 'translateX(100%)' },
    enterMs: 340, leaveMs: 220, enterEase: IOS, leaveEase: SINK,
  },
  center: {
    enter: { opacity: 0, transform: 'translateY(16px) scale(0.94)' },
    leave: { opacity: 0, transform: 'scale(0.96)' },
    enterMs: 260, leaveMs: 170, enterEase: IOS, leaveEase: 'ease-in',
  },
  button: {
    enter: { opacity: 0, transform: 'scale(0.88)' },
    leave: { opacity: 0, transform: 'scale(0.94)' },
    enterMs: 220, leaveMs: 150, enterEase: IOS, leaveEase: 'ease-in',
  },
  toast: {
    enter: { opacity: 0, transform: 'translateY(80px) scale(0.94)' },
    leave: { opacity: 0, transform: 'translateY(40px)' },
    enterMs: 350, leaveMs: 200, enterEase: 'cubic-bezier(0.3, 1.3, 0.5, 1)', leaveEase: 'ease-in',
  },
  veil: {
    enter: { opacity: 0 },
    leave: { opacity: 0 },
    enterMs: 240, leaveMs: 220, enterEase: 'ease', leaveEase: 'ease',
  },
} as const satisfies Record<string, Move>;

/** Um popup pode estar embrulhado em até tantos componentes que o `@if` de quem usa tira juntos. */
const WRAPPERS = 3;
/** Uma folha pode ficar solta das bordas por até isto. */
const LOOSE = 24;

/**
 * A entrada e a saída, no visual novo, de um popup que não é `app-bottom-sheet`. Vai no elemento
 * que o `@if` tira da página; nele ou dentro dele, `data-popup-veil` marca o fundo e `data-popup-panel` o
 * que se move (sem isso, é ele mesmo). O movimento sai do lugar onde o painel está: encostado
 * embaixo sobe, encostado de lado desliza, com `popupFrom` nasce do botão, no resto cresce do centro.
 *
 * Quem fecha não espera nada: o que sai é o DOM que o Angular já largou (`leaveAsGhost`). Nenhum
 * `transform` fica no fim. Com a chave desligada ou movimento reduzido não faz nada.
 */
@Directive({ selector: '[appPopupMotion]' })
export class PopupMotion {
  readonly appPopupMotion = input.required<PopupKind>();
  /** O botão que abriu. */
  readonly popupFrom = input<HTMLElement | null>(null);

  private readonly layer = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly on = untracked(inject(UiNext).on);
  private readonly router = inject(Router, { optional: true });
  private homes: readonly HTMLElement[] = [];
  private parts: readonly (readonly [HTMLElement, Move])[] = [];
  /** O que rolou por último: voltar ao DOM zera a rolagem. */
  private scrolled = { element: this.layer, scrollTop: 0 };

  constructor() {
    if (!this.on) return;
    afterNextRender(() => this.enter());
    inject(DestroyRef).onDestroy(() => this.leave());
  }

  private enter(): void {
    const { layer } = this;
    const position = getComputedStyle(layer).position;
    if (prefersReducedMotion() || !layer.animate || !/fixed|absolute/.test(position)) return;
    for (let at = layer.parentElement; at && this.homes.length < WRAPPERS; at = at.parentElement) {
      this.homes = [...this.homes, at];
      // Acima de quem o posiciona, um `absolute` cairia em outro lugar.
      if (position === 'absolute' && at === layer.offsetParent) break;
    }
    layer.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    this.parts = this.read();
    for (const [part, move] of this.parts) {
      // O CSS de hoje do próprio popup, se houver, tocaria por baixo.
      part.style.animation = 'none';
      part.animate([move.enter, {}], { duration: move.enterMs, easing: move.enterEase });
    }
  }

  private read(): readonly (readonly [HTMLElement, Move])[] {
    const { layer } = this;
    const kind = this.appPopupMotion();
    const panel = layer.querySelector<HTMLElement>('[data-popup-panel]') ?? layer;
    if (kind !== 'popup') return [[panel, MOVES[kind]]];
    const veil = layer.hasAttribute('data-popup-veil')
      ? layer
      : layer.querySelector<HTMLElement>('[data-popup-veil]');
    const move = this.moveOf(panel);
    return veil ? [[veil, MOVES.veil], [panel, move]] : [[panel, move]];
  }

  private moveOf(panel: HTMLElement): Move {
    const { innerWidth, innerHeight } = panel.ownerDocument.defaultView ?? window;
    const at = panel.getBoundingClientRect();
    if (at.width >= innerWidth - LOOSE * 2 && at.bottom >= innerHeight - LOOSE) return MOVES.sheet;
    const from = this.popupFrom()?.getBoundingClientRect();
    if (from?.width) {
      const x = Math.min(Math.max(from.left + from.width / 2 - at.left, 0), at.width);
      const y = from.top + from.height / 2 < at.top + at.height / 2 ? 0 : at.height;
      panel.style.transformOrigin = `${x}px ${y}px`;
      return MOVES.button;
    }
    return at.height >= innerHeight - 1 && at.right >= innerWidth - 1 ? MOVES.side : MOVES.center;
  }

  private leave(): void {
    const { layer } = this;
    // A página inteira está saindo (sair da conta, trocar de empresa): a cópia sai junto com ela, em
    // vez de subir para a tela seguinte.
    const homes = this.router?.currentNavigation() ? this.homes.slice(0, 1) : this.homes;
    const home = homes.find((one) => one.isConnected);
    if (!home) return;
    // O Angular ainda vai tirar `layer` da página, no fim desta renderização: sai o conteúdo dele,
    // com a mesma casca. Sem os ids: aberto de novo antes de este sair, o popup teria dois. Os de um
    // desenho ficam: é por eles que ele acha as próprias cores.
    const ghost = layer.cloneNode() as HTMLElement;
    ghost.append(...Array.from(layer.childNodes));
    ghost.removeAttribute('id');
    for (const el of Array.from(ghost.querySelectorAll('[id]'))) {
      if (!el.closest('svg')) el.removeAttribute('id');
    }
    ghost.removeAttribute('role');
    const own = (el: HTMLElement): HTMLElement => (el === layer ? ghost : el);
    const scrolled = { element: own(this.scrolled.element), scrollTop: this.scrolled.scrollTop };
    leaveAsGhost(ghost, home, scrolled, (gone) => {
      const moves = this.parts.map(([part, move]) =>
        own(part).animate([{}, move.leave], { duration: move.leaveMs, easing: move.leaveEase, fill: 'forwards' }),
      );
      void Promise.allSettled(moves.map((move) => move.finished)).then(gone);
    });
    // Saiu junto o componente que o embrulhava: volta para quem ficou, antes do próximo quadro.
    queueMicrotask(() => {
      const left = ghost.isConnected ? undefined : homes.find((one) => one.isConnected);
      if (left) putBack(ghost, left, scrolled);
    });
  }

  private readonly onScroll = (event: Event): void => {
    const element = event.target;
    if (element instanceof HTMLElement) this.scrolled = { element, scrollTop: element.scrollTop };
  };
}
