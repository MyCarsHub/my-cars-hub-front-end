import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { InviteSteps } from '../invite-look/invite-steps';

/** Quantas telas a jornada do proprietário tem até a área: CPF, código do e-mail, termos. */
export const OWNER_JOURNEY_STEPS = 3;

/** Barra de passos da jornada do proprietário: a mesma dos outros cadastros, sempre de três. */
@Component({
  selector: 'app-owner-journey-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InviteSteps],
  host: { class: 'block' },
  template: `<app-invite-steps [current]="current()" [total]="total" />`,
})
export class OwnerJourneySteps {
  readonly current = input.required<number>();
  protected readonly total = OWNER_JOURNEY_STEPS;
}
