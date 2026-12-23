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
  /** Largura a partir da qual ela é um diálogo no centro. */
  readonly centeredFrom: string;
  busy(): boolean;
  /** Pediram para fechar: Esc, ou o dedo, que manda a velocidade com que soltou. */
  close(velocity?: number): void;
}

/** Um popup do visual novo enquanto está na tela: liga o movimento, a pilha e o teclado. */
export class LiveSheet implements StackedSheet {
  readonly layer: HTMLElement;
  readonly panel: HTMLElement;

  private readonly motion: SheetMotion;
  /** De onde o Angular vai tirá-lo: é para lá que o fantasma volta. */
  private readonly home: HTMLElement | null;
  private readonly leaveStack: () => boolean;
  private readonly stopKeyboard: () => void;
  private scrollTop = 0;
  private gone = false;

  constructor(
    private readonly parts: LiveSheetParts,
    private readonly stack: SheetStack,
  ) {
    const { host, layer, veil, panel, body } = parts;
    this.layer = layer;
    this.panel = panel;
    this.home = host.parentElement;
    this.motion = new SheetMotion({
      panel,
      veil,
      centeredFrom: parts.centeredFrom,
      locked: () => parts.busy(),
      progress: (shown) => stack.progress(this, shown),
      flung: (velocity) => parts.close(velocity),
    });
    this.leaveStack = stack.enter(this);
    this.stopKeyboard = followKeyboard(layer);
    body.addEventListener('scroll', () => (this.scrollTop = body.scrollTop), { passive: true });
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

  /** Sai da tela e só então avisa. */
  leave(gone: () => void, velocity?: number): void {
    this.motion.leave(() => {
      this.gone = true;
      gone();
    }, velocity);
  }

  comeBack(): void {
    this.gone = false;
    this.motion.comeBack();
  }

  /** O Angular tirou o componente. Se ele ainda estava na tela, sai como fantasma. */
  destroy(): void {
    const wasOnTop = this.leaveStack();
    this.stopKeyboard();
    if (this.gone || !wasOnTop || !this.motion.drawn || !this.home?.isConnected) {
      this.clear();
      return;
    }
    const body = { element: this.parts.body, scrollTop: this.scrollTop };
    leaveAsGhost(this.layer, this.home, body, (done) =>
      this.motion.leave(() => {
        this.clear();
        done();
      }),
    );
  }

  private clear(): void {
    this.motion.destroy();
    this.stack.progress(this, 0);
    this.layer.remove();
  }
}
