/**
 * A camada do topo do navegador (`popover="manual"`): quem está nela é desenhado por cima da página
 * inteira e mede pela tela, mesmo dentro de um pai com `transform`. É o que deixa a página recuar
 * sem levar o popup junto.
 */
export function hasTopLayer(): boolean {
  return typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
}

/** Sobe, por cima de quem já está lá. */
export function raise(layer: HTMLElement): void {
  if (hasTopLayer() && layer.isConnected && !layer.matches(':popover-open')) layer.showPopover();
}

/** Volta para o lugar dela na página, no z-index da classe. */
export function lower(layer: HTMLElement): void {
  if (hasTopLayer() && layer.matches(':popover-open')) layer.hidePopover();
}
