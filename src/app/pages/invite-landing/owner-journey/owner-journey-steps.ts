import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Quantas telas a jornada do proprietário tem até a área: CPF, código do e-mail, termos. */
export const OWNER_JOURNEY_STEPS = 3;

/**
 * Barra de passos da jornada do proprietário. A barra é decoração (`aria-hidden`); o texto
 * "Passo X de 3" é o que o leitor de tela lê.
 */
@Component({
  selector: 'app-owner-journey-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `
    <div class="grid grid-cols-3 gap-1.5" aria-hidden="true" data-owner-steps>
      @for (n of steps; track n) {
        <span
          class="h-1 rounded-full transition-colors duration-500"
          [class]="n <= current() ? 'bg-primary-500' : 'bg-surface-strong'"
        ></span>
      }
    </div>
    <p class="text-[13px] font-semibold uppercase tracking-wide text-fg-subtle">{{ label() }}</p>
  `,
})
export class OwnerJourneySteps {
  readonly current = input.required<number>();
  protected readonly steps = Array.from({ length: OWNER_JOURNEY_STEPS }, (_, i) => i + 1);
  protected readonly label = computed(() => `Passo ${this.current()} de ${OWNER_JOURNEY_STEPS}`);
}
