/**
 * A camada do topo do navegador (`popover="manual"`): quem está nela é desenhado por cima da página
 * inteira e mede pela tela, mesmo dentro de um pai com `transform`. É o que deixa a página recuar
 * sem levar o popup junto.
 */
export function hasTopLayer(): boolean {
  return typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
}

/** Sobe, por cima de quem já está lá. Quem não é `popover` fica onde está. */
export function raise(layer: HTMLElement): void {
  if (!hasTopLayer() || !layer.hasAttribute('popover') || !layer.isConnected) return;
  if (!layer.matches(':popover-open')) layer.showPopover();
}

/** Volta para o lugar dela na página, no z-index da classe. */
export function lower(layer: HTMLElement): void {
  if (hasTopLayer() && layer.matches(':popover-open')) layer.hidePopover();
}

/** Quem ganha quando os dois estão por cima de tudo: o aviso fica acima do bloqueio de acesso. */
export const TOP_RANK = { paywall: 1, toast: 2 } as const;
export type TopRank = (typeof TOP_RANK)[keyof typeof TOP_RANK];
const ranks = new WeakMap<EventTarget, TopRank>();

/**
 * Põe `layer` por cima de tudo que já está na camada do topo, inclusive uma folha aberta: o aviso
 * e o bloqueio de acesso não podem nascer atrás dela. Só no visual novo, o único em que as folhas
 * moram ali; lê a classe do `<html>` para servir também a quem está no pacote inicial. Quem usa
 * desfaz, no próprio CSS, o que o navegador põe em `[popover]`. Responde se subiu.
 */
export function raiseAboveAll(layer: HTMLElement, rank: TopRank): boolean {
  if (!hasTopLayer()) return false;
  if (!layer.ownerDocument.documentElement.classList.contains('ui-next')) return false;
  ranks.set(layer, rank);
  layer.setAttribute('popover', 'manual');
  lower(layer);
  raise(layer);
  return true;
}

/**
 * Outra camada que abre DEPOIS entraria por cima: `layer` sobe de novo, a não ser que a outra tenha
 * posto maior. `layer` responde `null` enquanto não há o que mostrar. O `toggle` do popover não
 * borbulha, por isso a captura. Devolve quem para de ouvir.
 */
export function stayAbove(
  document: Document,
  rank: TopRank,
  layer: () => HTMLElement | null,
): () => void {
  const onToggle = (event: Event) => {
    if ((event as ToggleEvent).newState !== 'open' || !event.target) return;
    const own = layer();
    if (!own || event.target === own || (ranks.get(event.target) ?? 0) > rank) return;
    raiseAboveAll(own, rank);
  };
  document.addEventListener('toggle', onToggle, true);
  return () => document.removeEventListener('toggle', onToggle, true);
}
