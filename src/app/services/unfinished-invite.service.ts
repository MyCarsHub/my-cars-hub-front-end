import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, tap, throwIfEmpty } from 'rxjs';

import type { MeResponse } from '../types/me-response.type';
import type { Membership } from '../types/membership.type';
import { AuthService } from './auth.service';
import { pickLoginCompany } from './company-role-priority';
import { CompanySelectionService } from './company-selection.service';
import { ownedErrors } from './http-errors.context';
import { InviteOnboardingTokenStore } from './invite-onboarding-token.store';
import { tokenIds } from './same-session';
import { SessionService } from './session.service';
import { TenantCachesService } from './tenant-caches.service';

/** The registration of an accepted invite. Its guard asks for the token of the invite. */
export const INVITE_REGISTRATION_ROUTE = '/convite/cadastro';

/**
 * Reasons `/login` explains (`?erro=`) when an invite left halfway does not open: the server refused
 * it, or it could not be read.
 */
export const LOGIN_ERROR_INVITE = 'convite';
export const LOGIN_ERROR_UNREAD = 'dados';

/** Refused for good (cancelled, expired, no longer his)? Anything else may work on the next try. */
export function inviteRefused(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return false;
  return [400, 403, 404, 409, 410].includes(error.status);
}

/**
 * An invite accepted and left halfway (FIX-1096). Who has no other company to open goes back to THAT
 * registration, never to "create your company": after the login and after a hard reload.
 */
@Injectable({ providedIn: 'root' })
export class UnfinishedInviteService {
  private readonly auth = inject(AuthService);
  private readonly companySelection = inject(CompanySelectionService);
  private readonly registrationToken = inject(InviteOnboardingTokenStore);
  private readonly session = inject(SessionService);
  private readonly tenantCaches = inject(TenantCachesService);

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
  open(invite: Pick<Membership, 'companyId'>): Observable<boolean> {
    const before = {
      token: this.session.getItem('token'),
      companyId: this.session.getItem('selectedCompanyId'),
    };
    // The caller tells the refusal in its own words: no second notice over it.
    return this.companySelection.selectDetailed(invite.companyId, ownedErrors()).pipe(
      switchMap((outcome) =>
        outcome.kind === 'INVITE_ONBOARDING'
          ? of(true)
          : this.auth.hydrateSession().pipe(
              tap((me) => this.enter(invite.companyId, me, before.companyId)),
              map(() => false),
              throwIfEmpty(),
              catchError((error: unknown) => {
                // Unread companies: back to the token of before, that matches what is selected.
                // Not when the session ended or changed in the meantime.
                if (before.token && this.session.getItem('token') === outcome.token) {
                  this.session.setToken(before.token);
                }
                throw error;
              }),
            ),
      ),
    );
  }

  /**
   * The company of the token is the one on the screen. `hydrateSession()` selects by role priority,
   * so who already owns another company would see that one while the requests go to this one.
   */
  private enter(companyId: string, me: MeResponse, previous: string | null): void {
    // Before the new selection: what this tab holds is of the company that is left.
    if (previous !== companyId) this.tenantCaches.resetAll();
    const company = me.companies?.find((c) => c.companyId === companyId);
    this.session.setItem('selectedCompanyId', companyId);
    this.session.setItem('selectedCompanyName', company?.companyName ?? '');
    this.session.setItem(
      'selectedRole',
      company?.role ?? this.session.getCompanyRoleFromToken() ?? '',
    );
  }

  /**
   * The token of the registration lives half an hour. A new one for the SAME invite, asked by the
   * session of this tab; `null` when that session is of nobody, or of somebody else.
   */
  renew(): Observable<boolean> | null {
    const { sub, companyId } = tokenIds(this.registrationToken.get()) ?? {};
    const person = this.session.getIdentityFromToken()?.id;
    if (!person || sub !== person || typeof companyId !== 'string') return null;
    return this.open({ companyId });
  }
}
