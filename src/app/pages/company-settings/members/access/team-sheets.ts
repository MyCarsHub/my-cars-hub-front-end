import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import type { InviteStart } from '../invite-sheet';
import type { MemberRow } from '../members.model';
import { PersonAccess } from './person-access';
import { TeamAccess } from './team-access';
import { TeamInvite } from './team-invite';

/**
 * The two sheets of the accesses, downloaded only with `STAFF_ACCESS` on. In a component of its own
 * because a `@defer` in the page would make every test that mounts it asynchronous.
 */
@Component({
  selector: 'app-team-sheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PersonAccess, TeamInvite],
  template: `
    @defer (when team.on()) {
      @if (team.inviting()) {
        <app-team-invite
          [companyName]="companyName()"
          [members]="members()"
          [callerRole]="callerRole()"
          (closed)="team.inviting.set(false)"
          (handOff)="handOff.emit($event)"
          (existing)="team.change($event)"
        />
      }
      @if (team.person(); as target) {
        <app-person-access
          [row]="team.latest(target, members())"
          [callerRole]="callerRole()"
          [start]="target.start"
          (closed)="team.person.set(null)"
          (remove)="leave($event)"
        />
      }
    }
  `,
})
export class TeamSheets {
  protected readonly team = inject(TeamAccess);

  readonly companyName = input<string | null>(null);
  readonly members = input.required<readonly MemberRow[]>();
  readonly callerRole = input<string | null>(null);

  readonly handOff = output<InviteStart>();
  readonly remove = output<MemberRow>();

  protected leave(row: MemberRow): void {
    this.team.person.set(null);
    this.remove.emit(row);
  }
}
