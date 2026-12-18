import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import { InvitesService } from '../../../services/invites.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { InviteResponse, ResendInviteResponse } from '../../../types/invite.types';
import { InviteRow, OwnerByEmail } from './members.model';

/**
 * The owner invites inside the Members list (page-scoped: provided by `CompanyMembers`).
 *
 * `GET /v1/invites` returns the owner invites too, but with no owner id and no name. Two
 * things need the owner: the row title (the owner's name, not a bare e-mail) and the resend.
 * Resending an owner invite by its id would mail the TEAM text; the owner endpoint mails the
 * owner text (read-only area, code without Google). So the owners list is read ONCE, only
 * when an owner invite is on the list, and joined by e-mail. A row that does not match (the
 * invite went to an e-mail other than the registration's) still resends by id: it keeps
 * working, with the team wording.
 */
@Injectable()
export class MembersOwnerInvites {
  private readonly owners = inject(OwnersService);
  private readonly access = inject(OwnerAccessService);
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);

  private readonly _byEmail = signal<OwnerByEmail>(new Map());
  readonly byEmail = this._byEmail.asReadonly();
  private requested = false;

  /** Reads the owners once, and only if some invite on the list is an owner's. */
  syncWith(invites: readonly InviteResponse[]): void {
    if (this.requested || !invites.some((i) => i.role === 'VEHICLE_OWNER')) return;
    this.requested = true;
    this.owners.list().subscribe({
      next: (list) => {
        const map = new Map<string, { id: string; name: string }>();
        for (const o of list) {
          const email = (o.email ?? '').trim().toLowerCase();
          if (email && !map.has(email)) map.set(email, { id: o.id, name: o.fullName });
        }
        this._byEmail.set(map);
      },
      // Without the owners the rows still work (title = e-mail, resend by id): no banner.
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  /** The resend that matches the row: the owner endpoint for a known owner, by id otherwise. */
  resend(row: InviteRow): Observable<ResendInviteResponse> {
    return row.role === 'VEHICLE_OWNER' && row.ownerId
      ? this.access.reinviteWithLink(row.ownerId, row.email)
      : this.invites.resend(row.id);
  }
}
