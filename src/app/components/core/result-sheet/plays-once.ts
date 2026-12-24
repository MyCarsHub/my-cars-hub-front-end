import { Signal, effect, linkedSignal } from '@angular/core';

import { prefersReducedMotion } from '../../../utils/spring';

/** Passou do fim da última entrada: daqui em diante a peça fica no estado final. */
export const ENTRANCE_OVER_MS = 1200;

/**
 * `true` enquanto a entrada de uma peça toca. Quem usa liga as classes de movimento de `styles.css`
 * só enquanto ele vale: a folha que sai e volta da camada do topo do navegador, ou um dado que
 * troca depois, recomeçaria toda animação CSS que ainda estivesse no elemento.
 *
 * Outro valor de `scene` é outra cena, e toca de novo. Com movimento reduzido nunca é `true`.
 * Precisa de contexto de injeção.
 */
export function playsOnce(scene: () => unknown = () => null): Signal<boolean> {
  const playing = linkedSignal({ source: scene, computation: () => !prefersReducedMotion() });
  effect((onCleanup) => {
    scene();
    const over = setTimeout(() => playing.set(false), ENTRANCE_OVER_MS);
    onCleanup(() => clearTimeout(over));
  });
  return playing.asReadonly();
}
