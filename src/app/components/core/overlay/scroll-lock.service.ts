import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

/**
 * A trava de rolagem da página, UMA para o app todo.
 *
 * Quem abre algo por cima da página pede `hold()` e guarda a função que devolve. A página só volta
 * a rolar quando o ÚLTIMO soltar, na ordem que for: antes cada popup guardava o `overflow` que
 * achou, e fechar dois fora de ordem deixava a página presa.
 */
@Injectable({ providedIn: 'root' })
export class ScrollLock {
  private readonly style = inject(DOCUMENT).body.style;
  private readonly holders = signal(0);
  private held = 0;
  /** O `overflow` que a página tinha antes do primeiro. */
  private before = '';

  /** Quantos estão segurando agora. */
  readonly count = this.holders.asReadonly();

  /** Trava e devolve quem solta. Soltar duas vezes não solta o do outro. */
  hold(): () => void {
    if (this.held === 0) {
      this.before = this.style.overflow;
      this.style.overflow = 'hidden';
    }
    this.holders.set(++this.held);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holders.set(--this.held);
      if (this.held === 0) this.style.overflow = this.before;
    };
  }
}
