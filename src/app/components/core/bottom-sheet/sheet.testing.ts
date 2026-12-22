import { vi } from 'vitest';

/** O jsdom não mede nada: sem altura a folha se comporta como quem nunca apareceu na tela. */
export function stubSheetHeight(px: number): void {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(px);
}

/** O jsdom não tem `matchMedia`. Responde `true` às consultas que contêm um dos trechos. */
export function stubMedia(...matching: string[]): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.some((part) => query.includes(part)),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** O jsdom não tem `popover`: finge a camada do topo e diz quem está nela, na ordem. */
export function stubTopLayer(): HTMLElement[] {
  const top: HTMLElement[] = [];
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    return selector === ':popover-open'
      ? top.includes(this as HTMLElement)
      : matches.call(this, selector);
  });
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      top.push(this);
    },
    hidePopover(this: HTMLElement) {
      top.splice(top.indexOf(this), 1);
    },
  });
  return top;
}

export function dropTopLayer(): void {
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
}

/** Um dedo em `target`: desce, anda pelos pontos `[y, ms desde o começo]` e solta. */
export function drag(
  target: HTMLElement,
  points: readonly (readonly [y: number, at: number])[],
  { pointerType = 'touch', releasedAt = points[points.length - 1][1] } = {},
): void {
  const send = (type: string, y: number, at: number): void => {
    const init = { bubbles: true, cancelable: true, pointerId: 1, clientX: 100, clientY: y };
    const event = new PointerEvent(type, { ...init, pointerType });
    Object.defineProperty(event, 'timeStamp', { value: at });
    target.dispatchEvent(event);
  };
  send('pointerdown', points[0][0], points[0][1]);
  for (const [y, at] of points.slice(1)) send('pointermove', y, at);
  send('pointerup', points[points.length - 1][0], releasedAt);
}
