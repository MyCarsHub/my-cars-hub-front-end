/** Respiro entre o painel e o campo, e entre o painel e a borda da tela. */
const GAP = 8;

/** Põe o painel solto embaixo do campo; em cima quando embaixo não cabe e em cima há mais espaço. */
export function placePanel(
  panel: HTMLElement,
  field: HTMLElement,
  view: Pick<Window, 'innerWidth' | 'innerHeight'>,
): void {
  const box = field.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = panel;
  const below = view.innerHeight - box.bottom;
  const up = below < height + GAP * 2 && box.top > below;
  const top = up ? box.top - height - GAP : box.bottom + GAP;
  panel.style.top = `${Math.max(GAP, Math.min(top, view.innerHeight - height - GAP))}px`;
  panel.style.left = `${Math.max(GAP, Math.min(box.left, view.innerWidth - width - GAP))}px`;
}

/**
 * Põe o painel e o mantém no lugar enquanto a página rola, a janela muda ou o mês muda de altura.
 * Devolve quem solta.
 */
export function keepPlaced(panel: HTMLElement, field: HTMLElement, view: Window): () => void {
  const place = (): void => placePanel(panel, field, view);
  place();
  view.addEventListener('scroll', place, { capture: true, passive: true });
  view.addEventListener('resize', place);
  const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
  size?.observe(panel);
  return () => {
    view.removeEventListener('scroll', place, { capture: true });
    view.removeEventListener('resize', place);
    size?.disconnect();
  };
}
