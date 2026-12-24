import { DestroyRef, Directive, ElementRef, afterNextRender, inject, untracked } from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { prefersReducedMotion } from '../../../utils/spring';

const EASE_MS = 240;

/**
 * Para o bloco que só depois de ler sabe o tamanho que tem (ou que não existe) e fica acima de
 * cartões que já entraram: a altura dele abre ou fecha macia, em vez de empurrar tudo de uma vez.
 * Reserve antes o que der; isto cuida só da diferença. Vai num elemento que envolve o bloco, com as
 * margens dentro dele (`flow-root`). Depois do primeiro toque dentro do bloco quem muda a altura é a
 * pessoa, e isto para. Com a chave desligada ou movimento reduzido não faz nada.
 */
@Directive({ selector: '[appEaseHeight]' })
export class EaseHeight {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly on = untracked(inject(UiNext).on);
  private height = 0;
  private running: Animation | null = null;

  constructor() {
    if (!this.on) return;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (prefersReducedMotion() || !this.host.animate || typeof MutationObserver === 'undefined') return;
      this.height = this.host.offsetHeight;
      // Responde antes do quadro ser pintado.
      const observer = new MutationObserver(() => this.ease());
      observer.observe(this.host, { childList: true, characterData: true, subtree: true });
      const stop = () => {
        observer.disconnect();
        this.running?.cancel();
      };
      for (const type of ['pointerdown', 'keydown']) {
        this.host.addEventListener(type, stop, { capture: true, passive: true, once: true });
      }
      destroyRef.onDestroy(stop);
    });
  }

  private ease(): void {
    // No meio de uma abertura, a nova parte da altura que está na tela.
    const from = this.running?.playState === 'running' ? this.host.offsetHeight : this.height;
    // Só a própria: a subida da tela (`ScreenEntrance`) pode estar neste mesmo elemento.
    this.running?.cancel();
    this.running = null;
    this.height = this.host.offsetHeight;
    if (from === this.height) return;
    this.running = this.host.animate(
      [from, this.height].map((height) => ({ height: `${height}px`, overflowY: 'clip' })),
      { duration: EASE_MS, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }
}
