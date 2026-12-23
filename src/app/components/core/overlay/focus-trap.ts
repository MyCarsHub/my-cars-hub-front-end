/** O que o Tab alcança. `[tabindex="-1"]` recebe foco por código, mas não entra na volta. */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Os controles de `root`, na ordem do Tab. */
export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * O Tab gira dentro de `root`: do último volta ao primeiro e, com Shift, do primeiro (ou do próprio
 * `root`) vai ao último. Sem nenhum controle, o foco fica em `root`.
 *
 * A volta rola até o controle, como o Tab do navegador; `options` muda isso.
 */
export function trapTab(
  event: KeyboardEvent,
  root: HTMLElement,
  items: HTMLElement[],
  options?: FocusOptions,
): void {
  if (items.length === 0) {
    event.preventDefault();
    root.focus({ preventScroll: true });
    return;
  }
  const active = root.ownerDocument.activeElement;
  const index = items.indexOf(active as HTMLElement);
  const outside = !root.contains(active);
  const leaving = event.shiftKey ? index <= 0 : index === items.length - 1;
  if (!leaving && !outside) return;
  event.preventDefault();
  items[event.shiftKey ? items.length - 1 : 0].focus(options);
}
