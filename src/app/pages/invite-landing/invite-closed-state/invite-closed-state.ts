import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { initialOf } from '../invite-look/initial-of';
import { InviteShell } from '../invite-look/invite-shell';
import { InviteSituation } from '../invite-look/invite-situation';

const CLOSED_KINDS = ['declined', 'expired', 'revoked', 'used', 'not-found', 'no-token'] as const;

/** Screens of `/convite` where the invite cannot go on and nothing is left to retry. */
export type InviteClosedKind = (typeof CLOSED_KINDS)[number];

/** The closed screen for a landing view, or `null` when the view is not one of them. */
export function closedKindOf(view: string): InviteClosedKind | null {
  return (CLOSED_KINDS as readonly string[]).includes(view) ? (view as InviteClosedKind) : null;
}

/**
 * Closed screens of `/convite` (declined, expired, revoked, used, not found, incomplete link).
 * Presentation only: each one ends on a link, never on a call.
 */
@Component({
  selector: 'app-invite-closed-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, InviteShell, InviteSituation],
  templateUrl: './invite-closed-state.html',
})
export class InviteClosedState {
  readonly kind = input.required<InviteClosedKind>();
  readonly companyName = input('');
  readonly inviterName = input('');
  readonly roleLabel = input('');

  protected readonly who = computed(() => this.inviterName() || this.companyName());
  protected readonly inviterInitial = computed(() => initialOf(this.inviterName()));
}
