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

  /**
   * Põe na tela uma folha que mora dentro da página recuada (a que o menu abre enquanto ele sai).
   * No Safari, a que nasce com um pai em `transform` deixa de repintar: o que chega depois não
   * aparece. Por isso ela é montada com a página no lugar; tudo na mesma tarefa, nada pisca.
   */
  whileInPlace(layer: HTMLElement, raise: () => void): void {
    const frame = this.frame;
    const moved = frame?.style.transform;
    if (!frame || !moved) {
      raise();
      return;
    }
    try {
      frame.style.transform = '';
      layer.style.display = 'none';
      // Ler a altura obriga o navegador a desmontar e a remontar a folha agora.
      void layer.offsetHeight;
      layer.style.display = '';
      raise();
      void layer.offsetHeight;
    } finally {
      // Se a folha não subir, a página ainda volta para onde estava.
      layer.style.display = '';
      frame.style.transform = moved;
    }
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
