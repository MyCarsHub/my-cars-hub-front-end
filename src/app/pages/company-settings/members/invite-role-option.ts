import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { MembersIcon, MembersIconName } from './members-icon';

/**
 * One access level in "Quem você quer convidar?" (Gerenciador, Motorista, Proprietário),
 * applied to the native `<button>` so the click, `data-*` and ARIA stay on the caller.
 *
 * Anotações look: a canvas card on the sheet's surface, no border, the iOS press and a short
 * staggered entrance (`index`). Orange only marks the chosen option (ring and check).
 */
@Component({
  selector: 'button[appInviteRoleOption]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MembersIcon],
  host: {
    type: 'button',
    '[class]': 'hostClass()',
    '[style.--stagger-i]': 'index()',
  },
  template: `
    <span class="shrink-0 size-10 grid place-items-center rounded-full bg-surface text-fg-soft">
      <app-members-icon [name]="icon()" />
    </span>
    <span class="flex-1 min-w-0">
      <span class="block text-base font-semibold text-fg">{{ label() }}</span>
      <span class="block text-sm text-fg-muted mt-0.5 [text-wrap:pretty]">{{ description() }}</span>
    </span>
    <span class="shrink-0 self-center">
      @if (chosen()) {
        <span class="size-6 rounded-full bg-primary-500 text-white inline-flex items-center justify-center">
          <app-members-icon name="check" [size]="14" />
        </span>
      } @else {
        <span class="text-fg-faint"><app-members-icon name="chevR" /></span>
      }
    </span>
  `,
})
export class InviteRoleOption {
  readonly icon = input.required<MembersIconName>();
  readonly label = input.required<string>();
  readonly description = input.required<string>();
  readonly chosen = input(false);
  /** Position in the list, for the staggered entrance. */
  readonly index = input(0);

  protected readonly hostClass = computed(
    () =>
      'press press-soft enter-up w-full text-left flex items-start gap-3 rounded-2xl bg-canvas p-4 ' +
      'min-h-[72px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400' +
      (this.chosen() ? ' ring-2 ring-primary-500' : ''),
  );
}
