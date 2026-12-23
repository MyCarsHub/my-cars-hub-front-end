const EDGE_MARGIN = 8;
const TRIGGER_GAP = 6;
const MIN_PANEL_HEIGHT = 120;

export interface MenuPosition {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly maxHeight: number;
}

export const MENU_START: MenuPosition = {
  top: 0,
  left: 0,
  width: 224,
  maxHeight: MIN_PANEL_HEIGHT,
};

/**
 * Onde o painel fica: preso ao gatilho em coordenadas de tela, sem passar das bordas e virado para
 * cima quando não cabe embaixo.
 */
export function placeMenu(
  anchor: DOMRect,
  menu: { readonly width: number; readonly height: number },
  view: { readonly innerWidth: number; readonly innerHeight: number },
): MenuPosition {
  const width = Math.max(Math.min(menu.width, view.innerWidth - EDGE_MARGIN * 2), 0);
  const left = Math.min(
    Math.max(anchor.right - width, EDGE_MARGIN),
    Math.max(view.innerWidth - width - EDGE_MARGIN, EDGE_MARGIN),
  );

  const spaceBelow = view.innerHeight - anchor.bottom - TRIGGER_GAP - EDGE_MARGIN;
  const spaceAbove = anchor.top - TRIGGER_GAP - EDGE_MARGIN;
  const flipUp = menu.height > spaceBelow && spaceAbove > spaceBelow;

  const maxHeight = Math.max(flipUp ? spaceAbove : spaceBelow, MIN_PANEL_HEIGHT);
  const top = flipUp
    ? Math.max(anchor.top - TRIGGER_GAP - Math.min(menu.height, maxHeight), EDGE_MARGIN)
    : anchor.bottom + TRIGGER_GAP;

  return { top, left, width, maxHeight };
}
