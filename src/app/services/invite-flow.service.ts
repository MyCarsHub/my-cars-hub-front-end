import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  InviteAcceptAsMemberResponse,
  InviteAcceptResponse,
  InviteOnboardingContext,
  InviteValidateResponse,
  DriverOnboardingRequest,
  DriverOnboardingResponse,
  ManagerOnboardingRequest,
  ManagerOnboardingResponse,
} from '../types/invite-flow.types';
import { AuthService } from './auth.service';
import { endSessionKeepingInvite, isMembershipEnded } from './ended-session';
import { SILENT_HTTP_ERRORS } from './http-errors.context';
import { inviteFlowErrorCode } from './invite-flow-errors';
import { InviteOnboardingTokenStore } from './invite-onboarding-token.store';
import { sessionIdentity } from './same-session';
import { SessionService } from './session.service';
import { UnfinishedInviteService, inviteRefused } from './unfinished-invite.service';

const INVITES = `${environment.apiUrl}/invites`;
const ONBOARDING = `${environment.apiUrl}/invite-onboarding`;

/**
 * Every call here is `SILENT_HTTP_ERRORS`: the invite screens own their errors (by `code`),
 * and the global interceptor's 401 branch would otherwise run `session.clear()` (wiping a
 * normal session the same tab may hold) for what is only a rejected invite credential.
 */
const owned = () => new HttpContext().set(SILENT_HTTP_ERRORS, true);

/** What `select-company` answered about the invite, in the codes the registration already explains. */
const onboardingRefusal = (code: 'ONBOARDING_TOKEN_REVOKED' | 'ONBOARDING_ALREADY_DONE') =>
  new HttpErrorResponse({ status: 409, error: { code } });

/** HTTP client of the new invite flow plus the one place that turns an ACCESS token into a session. */
@Injectable({ providedIn: 'root' })
export class InviteFlowService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly invites = inject(UnfinishedInviteService);
  private readonly onboardingToken = inject(InviteOnboardingTokenStore);

  /** `POST /v1/invites/validate` - public. */
  validate(token: string): Observable<InviteValidateResponse> {
    return this.http.post<InviteValidateResponse>(
      `${INVITES}/validate`,
      { token },
      { context: owned() },
    );
  }

  /** `POST /v1/invites/accept` - public; never returns an access token. */
  accept(token: string, cpf: string): Observable<InviteAcceptResponse> {
    return this.http.post<InviteAcceptResponse>(
      `${INVITES}/accept`,
      { token, cpf },
      { context: owned() },
    );
  }

  /**
   * `POST /v1/invites/accept/owner-code/start` - public. Mails a 6-digit code to the INVITE's
   * own address (owner invite, no-Google path). Always 204: it never says whether the token
   * exists or the hourly send cap was hit, so the resend cooldown lives on the screen.
   */
  startOwnerCode(token: string): Observable<void> {
    return this.http.post<void>(`${INVITES}/accept/owner-code/start`, { token }, { context: owned() });
  }

  /**
   * `POST /v1/invites/accept/owner-code/verify` - public. Code + CPF; answers the same body as
   * `accept` (an ONBOARDING token, `next: MANAGER_ONBOARDING` for the terms step).
   */
  verifyOwnerCode(token: string, code: string, cpf: string): Observable<InviteAcceptResponse> {
    return this.http.post<InviteAcceptResponse>(
      `${INVITES}/accept/owner-code/verify`,
      { token, code, cpf },
      { context: owned() },
    );
  }

  /**
   * `POST /v1/invites/accept-as-member` - needs the Google session (normal token). Who was removed
   * and invited again may still hold the session of the company that removed them, which the server
   * refuses here too: that session ends, the invite stays, and the page asks for a new login.
   */
  acceptAsMember(token: string): Observable<InviteAcceptAsMemberResponse> {
    return defer(() => {
      const who = sessionIdentity(this.session);
      return this.http
        .post<InviteAcceptAsMemberResponse>(
          `${INVITES}/accept-as-member`,
          { token },
          { context: owned() },
        )
        .pipe(
          catchError((error: unknown) => {
            if (!isMembershipEnded(error)) return throwError(() => error);
            if (sessionIdentity(this.session) === who) endSessionKeepingInvite(this.session);
            return throwError(
              () =>
                new HttpErrorResponse({
                  status: 403,
                  error: { code: 'INVITE_GOOGLE_ACCOUNT_REQUIRED' },
                }),
            );
          }),
        );
    });
  }

  /** `GET /v1/invite-onboarding` - the interceptor attaches the onboarding token. */
  /**
   * Owner invite of an added company: "Recusar convite". Public and blind to Authorization; the
   * token goes in the BODY, never in the URL (audit 29/11). 204, also when repeated.
   */
  decline(token: string): Observable<void> {
    return this.http.post<void>(`${INVITES}/decline`, { token }, { context: owned() });
  }

  loadOnboarding(): Observable<InviteOnboardingContext> {
    return this.inTime(
      this.http.get<InviteOnboardingContext>(ONBOARDING, { context: owned() }),
    );
  }

  /** `POST /v1/invite-onboarding/manager`. */
  submitManager(payload: ManagerOnboardingRequest): Observable<ManagerOnboardingResponse> {
    return this.inTime(
      this.http.post<ManagerOnboardingResponse>(`${ONBOARDING}/manager`, payload, {
        context: owned(),
      }),
    );
  }

  /** `POST /v1/invite-onboarding/driver` - the interceptor attaches the onboarding token. */
  submitDriver(payload: DriverOnboardingRequest): Observable<DriverOnboardingResponse> {
    return this.inTime(
      this.http.post<DriverOnboardingResponse>(`${ONBOARDING}/driver`, payload, {
        context: owned(),
      }),
    );
  }

  /**
   * The onboarding token lives half an hour, and who left the page open comes back later. The
   * server refuses it before reading the body, so with a new token the same request goes again,
   * once. A second refusal, or nobody signed in to ask for a new one, reaches the screen as it is.
   */
  private inTime<T>(request: Observable<T>): Observable<T> {
    return request.pipe(
      catchError((expired: unknown) => {
        const renewal =
          inviteFlowErrorCode(expired) === 'TOKEN_EXPIRED' ? this.invites.renew() : null;
        if (!renewal) throw expired;
        return renewal.pipe(
          catchError((error: unknown) => {
            throw inviteRefused(error) ? onboardingRefusal('ONBOARDING_TOKEN_REVOKED') : error;
          }),
          switchMap((opens) => {
            if (opens) return request;
            this.onboardingToken.clear();
            throw onboardingRefusal('ONBOARDING_ALREADY_DONE');
          }),
        );
      }),
    );
  }

  /**
   * The app's normal login path for an ACCESS token that is already company-scoped (same
   * writes as the old accept: no `/auth/me`, whose OWNER-first default could drop the member
   * into another tenant).
   *
   * Whatever session this tab held belongs to somebody else by now, so it is dropped first
   * through `logout()` (caches, impersonation, storage). That also deletes the onboarding
   * token and the stashed invite token, which is exactly what should happen on success.
   */
  signIn(accessToken: string, company: { name: string; role: string }, userName?: string): void {
    this.auth.logout();
    this.session.setToken(accessToken);
    this.auth.applyFinishResponse({
      token: accessToken,
      companyId: this.session.getCompanyIdFromToken() ?? undefined,
      companyName: company.name,
      role: company.role,
    });
    // `/auth/me` is skipped on this path, so the identity keys it would have written come from
    // the token's own claims; without them the shell and the profile render an empty person.
    const identity = this.session.getIdentityFromToken();
    if (identity?.id) this.session.setItem('id', identity.id);
    if (identity?.email) this.session.setItem('email', identity.email);
    const name = userName ?? identity?.name;
    if (name) this.session.setItem('name', name);
  }
}
