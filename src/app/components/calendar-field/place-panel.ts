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
