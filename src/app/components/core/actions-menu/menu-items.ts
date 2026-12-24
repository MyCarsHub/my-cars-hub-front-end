export const ITEM = '[role="menuitem"]';

/** Os itens de um menu aberto e o foco andando entre eles; os desligados ficam de fora. */
export class MenuItems {
  constructor(private readonly menu: () => HTMLElement | undefined) {}

  focusAt(index: number): void {
    const items = this.all();
    if (items.length === 0) return;
    const clamped = Math.min(Math.max(index, 0), items.length - 1);
    items[clamped].focus({ preventScroll: true });
  }

  focusLast(): void {
    this.focusAt(this.all().length - 1);
  }

  /** Um para a frente ou para trás, dando a volta nas pontas. */
  move(delta: number): void {
    const items = this.all();
    if (items.length === 0) return;
    const current = items.findIndex((item) => item === item.ownerDocument.activeElement);
    const next = current === -1 ? 0 : (current + delta + items.length) % items.length;
    items[next].focus({ preventScroll: true });
  }

  private all(): HTMLElement[] {
    const enabled = `${ITEM}:not([disabled]):not([aria-disabled="true"])`;
    return Array.from(this.menu()?.querySelectorAll<HTMLElement>(enabled) ?? []);
  }
}
