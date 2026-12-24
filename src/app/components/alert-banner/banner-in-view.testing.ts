import { onTestFinished, vi } from 'vitest';

/** Teste: o que rolou até ficar à vista, pelo nome da tag. O jsdom não tem `scrollIntoView`. */
export function watchScroll() {
  const seen = vi.fn<(tag: string) => void>();
  Element.prototype.scrollIntoView = function (this: Element) {
    seen(this.tagName);
  };
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
  return seen;
}
