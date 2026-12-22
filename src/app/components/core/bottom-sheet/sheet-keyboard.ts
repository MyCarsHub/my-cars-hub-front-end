/** Menos que isto é a barra do navegador indo e vindo, não o teclado. */
const KEYBOARD_MIN_PX = 80;
/** Com a página ampliada a janela visível também encolhe, e não há teclado nenhum. */
const ZOOMED = 1.02;

/**
 * O teclado do celular cobre a página em vez de encolhê-la. Publica em `layer` o quanto ele cobre
 * (`--sheet-keyboard`) e o que sobrou da tela (`--sheet-view`). Devolve quem desliga.
 */
export function followKeyboard(layer: HTMLElement): () => void {
  const view = layer.ownerDocument.defaultView;
  const visible = view?.visualViewport;
  if (!view || !visible) return () => undefined;
  const update = (): void => {
    const covered = view.innerHeight - visible.height - visible.offsetTop;
    if (covered < KEYBOARD_MIN_PX || visible.scale > ZOOMED) {
      layer.style.removeProperty('--sheet-keyboard');
      layer.style.removeProperty('--sheet-view');
      return;
    }
    layer.style.setProperty('--sheet-keyboard', `${covered}px`);
    layer.style.setProperty('--sheet-view', `${visible.height}px`);
  };
  update();
  visible.addEventListener('resize', update);
  visible.addEventListener('scroll', update);
  return () => {
    visible.removeEventListener('resize', update);
    visible.removeEventListener('scroll', update);
  };
}
