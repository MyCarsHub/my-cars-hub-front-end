import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { LANDING_PAINS } from './landing-pains';

/**
 * "Reconhece alguma dessas?" — as dores do dono, uma por cartão. Um toque vira o cartão
 * para o que o MyCarsHub faz no lugar; a chave no topo vira todos de uma vez.
 *
 * As duas faces ficam no HTML (texto indexável e lido por leitor de tela); a face
 * escondida sai da árvore de acessibilidade com `aria-hidden`.
 */
@Component({
  selector: 'app-landing-pains',
  templateUrl: './landing-pains.component.html',
  styleUrl: './landing-pains.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingPainsComponent {
  protected readonly pains = LANDING_PAINS;
  private readonly flipped = signal<ReadonlySet<string>>(new Set());

  /** Todos virados: a chave do topo marca "Com o MyCarsHub". */
  protected readonly allFlipped = computed(() => this.flipped().size === this.pains.length);

  protected isFlipped(id: string): boolean {
    return this.flipped().has(id);
  }

  protected toggle(id: string): void {
    this.flipped.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected showAll(after: boolean): void {
    this.flipped.set(after ? new Set(this.pains.map((p) => p.id)) : new Set());
  }
}
