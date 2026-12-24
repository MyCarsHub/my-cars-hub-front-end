import { focusableIn } from '../overlay/focus-trap';
import { leaveAsGhost } from './sheet-ghost';
import { followKeyboard } from './sheet-keyboard';
import { SheetMotion } from './sheet-motion';
import { SheetStack, StackedSheet } from './sheet-stack.service';

export interface LiveSheetParts {
  readonly host: HTMLElement;
  readonly layer: HTMLElement;
  readonly veil: HTMLElement;
  readonly panel: HTMLElement;
  /** O que rola. */
  readonly body: HTMLElement;
  /** Centrado em qualquer tela, e a página atrás não recua: como o alerta do iPhone. */
  readonly alert: boolean;
  /** Ver `SheetMotionParts.inPlace`. */
  readonly inPlace: boolean;
  readonly pinned: boolean;
  busy(): boolean;
  /** Pediram para fechar: Esc, ou o dedo, que manda a velocidade com que soltou. */
  close(velocity?: number): void;
}

/** Um popup do visual novo enquanto está na tela: liga o movimento, a pilha e o teclado. */
export class LiveSheet implements StackedSheet {
  readonly layer: HTMLElement;
  readonly panel: HTMLElement;
  readonly pinned: boolean;

  private readonly motion: SheetMotion;
  /** De onde o Angular vai tirá-lo: é para lá que o fantasma volta. */
  private readonly home: HTMLElement | null;
  /** O pai pode sair junto (a folha mora dentro de outro componente): quem usa marca o que fica. */
  private readonly keeper: HTMLElement | null;
  private readonly leaveStack: () => boolean;
  private readonly stopKeyboard: () => void;
  private scrollTop = 0;
  private gone = false;
  private leaving = false;
  /** Onde o foco estava quando pediram para fechar. */
  private focused: HTMLElement | null = null;

  constructor(
    private readonly parts: LiveSheetParts,
    private readonly stack: SheetStack,
  ) {
    const { host, layer, veil, panel, body } = parts;
    this.layer = layer;
    this.panel = panel;
    this.pinned = parts.pinned;
    this.home = host.parentElement;
    this.keeper = host.closest('[data-sheet-home]');
    this.motion = new SheetMotion({
      panel,
      veil,
      alwaysCentered: parts.alert,
      inPlace: parts.inPlace,
      locked: () => parts.busy(),
      progress: (shown) => stack.progress(this, parts.alert ? 0 : shown),
      flung: (velocity) => parts.close(velocity),
    });
    this.leaveStack = stack.enter(this);
    this.stopKeyboard = followKeyboard(layer);
    body.addEventListener('scroll', () => (this.scrollTop = body.scrollTop), { passive: true });
    // Navegador antigo não conhece `inert`, e um toque aqui pode excluir ou dar baixa.
    panel.addEventListener('click', this.blockClick, { capture: true });
    this.motion.enter();
  }

  controls(): HTMLElement[] {
    return focusableIn(this.panel).filter((el) => el.checkVisibility?.() ?? true);
  }

  requestClose(): void {
    this.parts.close();
  }

  recede(amount: number): void {
    this.motion.recede(amount);
  }

  /** Sai da tela e só então avisa. Dispensada, a folha não aceita mais toque nem tecla. */
  leave(gone: () => void, velocity?: number): void {
    if (!this.leaving) {
      this.leaving = true;
      const active = this.panel.ownerDocument.activeElement;
      this.focused = active instanceof HTMLElement && this.panel.contains(active) ? active : null;
      this.panel.toggleAttribute('inert', true);
    }
    this.motion.leave(() => {
      this.gone = true;
      gone();
    }, velocity);
  }

  /**
   * Já fora da tela, antes de avisar quem pode recusar: devolve o foco, para um popup aberto na
   * resposta saber para onde voltar. O toque só volta a valer em `comeBack()`.
   */
  returnFocus(): void {
    this.panel.toggleAttribute('inert', false);
    this.focused?.focus({ preventScroll: true });
    this.focused = null;
  }

  comeBack(): void {
    this.gone = false;
    this.leaving = false;
    this.motion.comeBack();
  }

  /** O Angular tirou o componente. Se ele ainda estava na tela, sai como fantasma. */
  destroy(): void {
    const wasOnTop = this.leaveStack();
    this.stopKeyboard();
    const home = this.gone || !wasOnTop || !this.motion.drawn ? null : this.standingHome();
    if (!home) {
      this.clear();
      return;
    }
    const body = { element: this.parts.body, scrollTop: this.scrollTop };
    leaveAsGhost(this.layer, home, body, (done) =>
      this.motion.leave(() => {
        this.clear();
        done();
        if (home !== this.home) home.remove();
      }),
    );
  }

  /**
   * Onde o fantasma fica. Com `data-sheet-home`, o pai já saiu da página ou sai logo em seguida: vai
   * para uma cópia vazia dele, onde o estilo do `:host` vale.
   */
  private standingHome(): HTMLElement | null {
    if (!this.home || !this.keeper || this.keeper === this.home) {
      return this.home?.isConnected ? this.home : null;
    }
    if (!this.keeper.isConnected) return null;
    const copy = this.home.cloneNode(false) as HTMLElement;
    copy.removeAttribute('data-testid');
    this.keeper.append(copy);
    return copy;
  }

  private readonly blockClick = (event: Event): void => {
    if (!this.leaving) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private clear(): void {
    this.motion.destroy();
    this.stack.progress(this, 0);
    this.layer.remove();
  }
}
