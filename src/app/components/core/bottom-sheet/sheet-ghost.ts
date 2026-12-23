import { raise } from './top-layer';

/**
 * Quem usa um popup o tira da tela na hora (`@if` falso logo depois de confirmar), e o Angular leva
 * o DOM junto: ele sumiria sem sair. Aqui o DOM que ele deixou volta para o mesmo lugar, inerte e
 * mudo, só até a mola levá-lo embora.
 *
 * @param home o pai de onde ele saiu: as variáveis de CSS de quem usa continuam valendo.
 * @param leave move até fora da tela e chama a função recebida.
 */
export function leaveAsGhost(
  layer: HTMLElement,
  home: HTMLElement,
  body: { readonly element: HTMLElement; readonly scrollTop: number },
  leave: (gone: () => void) => void,
): void {
  const styles = keepStyles(layer.ownerDocument);
  // Para o leitor de tela, para o dedo e para quem procura um diálogo na página, já fechou.
  layer.toggleAttribute('inert', true);
  layer.style.pointerEvents = 'none';
  layer.removeAttribute('data-testid');
  layer.querySelector('[aria-modal]')?.removeAttribute('role');

  home.append(layer);
  raise(layer);
  // Voltar ao DOM zera a rolagem e recomeça as entradas em CSS do conteúdo.
  body.element.scrollTop = body.scrollTop;
  for (const animation of layer.getAnimations?.({ subtree: true }) ?? []) {
    if (Number(animation.effect?.getComputedTiming().endTime) < Infinity) animation.finish();
  }

  leave(() => {
    layer.remove();
    styles.release();
  });
}

/** O estilo de um componente sai da página com a última cópia dele; o fantasma ainda o usa. */
function keepStyles(document: Document): { release(): void } {
  const kept = new Set<Node>();
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap((record) => [...record.removedNodes])) {
      if (node.nodeName !== 'STYLE' || kept.has(node) || node.isConnected) continue;
      kept.add(node);
      document.head.append(node);
    }
  });
  observer.observe(document.head, { childList: true });
  return {
    release: () => {
      observer.disconnect();
      for (const node of kept) node.parentNode?.removeChild(node);
    },
  };
}
