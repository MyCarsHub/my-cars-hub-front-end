import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap, throwIfEmpty } from 'rxjs';

import type { MeResponse } from '../types/me-response.type';
import type { Membership } from '../types/membership.type';
import { AuthService } from './auth.service';
import { pickLoginCompany } from './company-role-priority';
import { CompanySelectionService } from './company-selection.service';

/** The registration of an accepted invite. Its guard asks for the token of the invite. */
export const INVITE_REGISTRATION_ROUTE = '/convite/cadastro';

/**
 * An invite accepted and left halfway (FIX-1096). Who has no other company to open goes back to THAT
 * registration, never to "create your company": after the login and after a hard reload.
 */
@Injectable({ providedIn: 'root' })
export class UnfinishedInviteService {
  private readonly auth = inject(AuthService);
  private readonly companySelection = inject(CompanySelectionService);

  /**
   * The invite whose registration opens. With two, the same rule as the login: the highest role,
   * then the oldest; the other one waits in the list of companies ("Concluir cadastro").
   */
  of(me: MeResponse): Membership | undefined {
    if ((me.companies?.length ?? 0) > 0) return undefined;
    const unfinished = (me.memberships ?? []).filter((m) => m.status === 'ONBOARDING');
    return pickLoginCompany(unfinished, me.defaultCompanyId);
  }

  /**
   * True: the registration is ready to open. False: it was finished somewhere else in the meantime,
   * and this tab now has the session of the company, with its list of companies.
   */
  open(invite: Membership): Observable<boolean> {
    return this.companySelection.selectDetailed(invite.companyId).pipe(
      switchMap(({ kind }) =>
        kind === 'INVITE_ONBOARDING'
          ? of(true)
          : this.auth.hydrateSession().pipe(
              map(() => false),
              throwIfEmpty(),
            ),
      ),
    );
  }
}
