import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PaintedCard } from '../../components/core/painted-card/painted-card';
import { PersonNamePipe } from '../../pipes/person-name.pipe';

/**
 * The orange card of who is signed in, the same on the profile of the rental company and on the
 * driver's. What else belongs in the card (the row of numbers) is projected.
 */
@Component({
  selector: 'app-profile-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PaintedCard, PersonNamePipe],
  host: { class: 'block min-w-0' },
  template: `
    <app-painted-card tone="orange" data-profile-hero>
      <span class="size-16 rounded-full bg-black/20 grid place-items-center text-2xl font-semibold" aria-hidden="true">
        {{ initials() }}
      </span>
      <div class="min-w-0">
        <h2 class="m-0 text-2xl font-semibold break-words">{{ name() | personName }}</h2>
        <p class="m-0 mt-1 text-sm break-words">{{ line() }}</p>
      </div>
      <ng-content />
    </app-painted-card>
  `,
})
export class ProfileHero {
  readonly name = input.required<string>();
  readonly initials = input.required<string>();
  /** The role and the company, under the name. */
  readonly line = input.required<string>();
}

/** "Sair da conta", the last thing on both profiles. */
@Component({
  selector: 'button[appProfileExit]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    type: 'button',
    'data-logout': '',
    class:
      'press w-full min-h-action rounded-button bg-surface text-sm font-semibold text-rose-600 dark:text-rose-300 ' +
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500',
  },
  template: `Sair da conta`,
})
export class ProfileExit {}
