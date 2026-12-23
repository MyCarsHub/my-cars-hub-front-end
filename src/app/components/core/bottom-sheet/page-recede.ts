import { SHEET_CENTERED } from './sheet-look';

/** Atrás de uma janela centrada a página recua bem menos: a janela não a toca. */
const PHONE = { scale: 0.072, down: 11, radius: 46 };
const DESKTOP = { scale: 0.022, down: 4, radius: 20 };
/** Abaixo disto ninguém vê: a página volta a ficar sem estilo nenhum. */
const REST = 0.002;

/**
 * A página que recua atrás de um popup. Só a casca do app tem um quadro do tamanho da tela para
 * recuar (`[data-main-scroller]` mora nele); onde a página rola no próprio `body`, fica parada.
 */
export class PageRecede {
  private frame: HTMLElement | null = null;
  private body = '';

  constructor(private readonly document: Document) {}

  /** `amount` de 0 (no lugar) a 1 (recuada). */
  to(amount: number): void {
    if (amount < REST) {
      this.rest();
      return;
    }
    const frame = (this.frame ??= this.take());
    if (!frame) return;
    const wide = this.document.defaultView?.matchMedia?.(SHEET_CENTERED).matches ?? false;
    const { scale, down, radius } = wide ? DESKTOP : PHONE;
    frame.style.transform = `translate3d(0, ${down * amount}px, 0) scale(${1 - scale * amount})`;
    frame.style.borderRadius = `${radius * amount}px`;
  }

  private take(): HTMLElement | null {
    const shell = this.document.querySelector('[data-main-scroller]')?.closest('app-shell');
    const frame = shell?.firstElementChild;
    if (!(frame instanceof HTMLElement)) return null;
    frame.style.transformOrigin = '50% 0';
    frame.style.willChange = 'transform';
    // Atrás dela é preto nos dois temas: é o vão que faz a página parecer que se afastou.
    this.body = this.document.body.style.backgroundColor;
    this.document.body.style.backgroundColor = 'black';
    return frame;
  }

  private rest(): void {
    const frame = this.frame;
    if (!frame) return;
    this.frame = null;
    for (const name of ['transform', 'border-radius', 'transform-origin', 'will-change']) {
      frame.style.removeProperty(name);
    }
    this.document.body.style.backgroundColor = this.body;
  }
}
