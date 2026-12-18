import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import { InvitesService } from '../../../services/invites.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { InviteResponse, ResendInviteResponse } from '../../../types/invite.types';
import { InviteRow, OwnerByEmail, ownersByUniqueEmail } from './members.model';

/**
 * The owner invites inside the Members list (page-scoped: provided by `CompanyMembers`).
 *
 * Two things need the invite's owner: the row title (the owner's name, not a bare e-mail)
 * and the resend (the owner endpoint mails the OWNER text; resending by id mails the team
 * text). The owner comes from the invite's own `vehicleOwnerId` when the backend sends it.
 * Only when some owner invite lacks it is the owners list read — once — and joined by
 * e-mail, keeping e-mails that exactly one owner has. Ambiguous or unknown rows resend by id.
 *
 * Never calls `DELETE /owners/{id}/access` from here: that also revokes ACTIVE access, so a
 * wrong match would silently cut off another owner.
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
    const needsJoin = invites.some(
      (i) => i.role === 'VEHICLE_OWNER' && (!i.vehicleOwnerId || !i.vehicleOwnerName),
    );
    if (this.requested || !needsJoin) return;
    this.requested = true;
    this.owners.list().subscribe({
      next: (list) => this._byEmail.set(ownersByUniqueEmail(list)),
      // Without the owners the rows still work (title = e-mail, resend by id): no banner.
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  /**
   * The resend that matches the row. A known owner: ONE `POST /owners/{id}/access/invite`
   * (owner wording, fresh link) — the backend revokes the old pending invite inside the same
   * transaction, so a refused POST (429, 409, 5xx) leaves the old invite alive and the row on
   * the list. Never cancel first from here: a failure after the cancel would leave the owner
   * with no invite at all. Anything else: resend by id.
   */
  resend(row: InviteRow): Observable<ResendInviteResponse> {
    const ownerId = row.role === 'VEHICLE_OWNER' ? row.ownerId : null;
    return ownerId ? this.access.inviteWithLink(ownerId, row.email) : this.invites.resend(row.id);
  }
}
