/**
 * Foco do menu da conta do proprietário. No celular ele é uma folha MODAL (o Tab gira dentro
 * dela); no computador é um balão sob o avatar, que fecha quando o foco sai dele.
 */

/** Abaixo de `lg` (1024px) o menu é a folha de baixo; acima, o balão. */
export const OWNER_SHEET_QUERY = '(max-width: 1023.98px)';

/** `true` quando a tela é estreita (folha modal). Sem `matchMedia` (SSR, JSDOM): balão. */
export function isSheetViewport(view: Window | null): boolean {
  return view?.matchMedia?.(OWNER_SHEET_QUERY)?.matches ?? false;
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ];
}

/** Tab no último item volta ao primeiro (e Shift+Tab no primeiro vai ao último). */
export function trapTab(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== 'Tab') return;
  const items = focusables(root);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = root.ownerDocument.activeElement;
  if (event.shiftKey && (active === first || !root.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * O foco saiu do balão para fora dele e do botão que o abre: hora de fechar. O botão fica de
 * fora porque o clique nele já alterna o menu.
 */
export function focusLeft(
  event: FocusEvent,
  root: HTMLElement,
  trigger: HTMLElement | null,
): boolean {
  const next = event.relatedTarget;
  if (!(next instanceof Node)) return false;
  return !root.contains(next) && !(trigger?.contains(next) ?? false);
}
