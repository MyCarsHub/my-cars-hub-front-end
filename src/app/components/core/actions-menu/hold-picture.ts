/**
 * A foto da linha já está na tela, a mesma foto grande ainda vai ser pedida: até ela chegar, o
 * quadro mostra a da linha. Sem isto a primeira cena de um menu com capa é um quadrado vazio.
 */
export function holdPicture(from: Element | null, frame: Element | null): void {
  const near = from?.querySelector('img');
  const big = frame?.querySelector('img');
  if (!near?.complete || !near.naturalWidth || !big || big.complete) return;
  const still = near.ownerDocument.createElement('canvas');
  still.width = near.naturalWidth;
  still.height = near.naturalHeight;
  const context = still.getContext('2d');
  if (!context) return;
  context.drawImage(near, 0, 0);
  still.className = 'absolute inset-0 size-full object-cover';
  big.after(still);
  for (const end of ['load', 'error']) {
    big.addEventListener(end, () => still.remove(), { once: true });
  }
}
