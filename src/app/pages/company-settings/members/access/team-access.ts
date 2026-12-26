import { Injectable, inject, signal } from '@angular/core';

import { FeatureFlagsService } from '../../../../services/feature-flags.service';
import type { MemberRow } from '../members.model';
import { isTeam } from './access-rights';
import type { PersonStep } from './person-access';

/** Which person is open and where their page starts. */
export interface PersonTarget {
  readonly row: MemberRow;
  readonly start: PersonStep;
}

/** What Membros keeps for the accesses of the team. With `STAFF_ACCESS` off nothing here opens. */
@Injectable()
export class TeamAccess {
  readonly on = inject(FeatureFlagsService).staffAccess;
  readonly inviting = signal(false);
  readonly person = signal<PersonTarget | null>(null);

  /** The page of this person exists: the owner, the driver and the vehicle owner have none. */
  opens(row: MemberRow): boolean {
    return this.on() && isTeam(row);
  }

  /** "Trocar acesso", after an invite to who is already in: straight to what can be changed. */
  change(row: MemberRow): void {
    this.inviting.set(false);
    this.person.set({ row, start: row.role === 'STAFF' ? 'access' : 'swap' });
  }

  /** The row as the list has it now: after a change the page shows the new set at once. */
  latest({ row }: PersonTarget, rows: readonly MemberRow[]): MemberRow {
    return rows.find(({ id }) => id === row.id) ?? row;
  }
}
