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

/**
 * Põe `layer` por cima de tudo que já está na camada do topo, inclusive uma folha aberta: o aviso
 * e o bloqueio de acesso não podem nascer atrás dela. Só no visual novo, o único em que as folhas
 * moram ali; lê a classe do `<html>` para servir também a quem está no pacote inicial. Quem usa
 * desfaz, no próprio CSS, o que o navegador põe em `[popover]`. Responde se subiu.
 */
export function raiseAboveAll(layer: HTMLElement): boolean {
  if (!hasTopLayer()) return false;
  if (!layer.ownerDocument.documentElement.classList.contains('ui-next')) return false;
  layer.setAttribute('popover', 'manual');
  lower(layer);
  raise(layer);
  return true;
}
