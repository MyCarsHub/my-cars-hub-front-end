import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import {
  Observable,
  catchError,
  defaultIfEmpty,
  defer,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  timeout,
} from 'rxjs';

import { environment } from '../../environments/environment';
import { MeResponse } from '../types/me-response.type';
import { AccessService } from './access.service';
import { CompanySelectionService } from './company-selection.service';
import { SILENT_HTTP_ERRORS } from './http-errors.context';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { isRoleGuard } from './role.guard';
import { sessionIdentity, whileSameSession } from './same-session';
import { writeKinds } from './own-space';
import { SessionService } from './session.service';
import { markAccessChanged, roleRenewals, writeStaffAccess } from './staff-access-session';

/** How long a navigation waits for the access of the team before it goes on without it. */
const READ_LIMIT_MS = 3000;

const silent = (): HttpContext => new HttpContext().set(SILENT_HTTP_ERRORS, true);

/**
 * Brings to the session what the owner decided about the person, without a new login: reads
 * `/auth/me`, keeps the `access` and the kind of each company, and asks for a new token when the role of the token is no longer
 * the one of the company. A failed reading changes nothing: what was not read is not granted.
 */
@Injectable({ providedIn: 'root' })
export class AccessSyncService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly companySelection = inject(CompanySelectionService);
  private readonly access = inject(AccessService);
  private readonly router = inject(Router);

  /**
   * One reading at a time for each session: a page that had five requests refused asks once, and
   * who switched company never waits for the answer of the one they left.
   */
  private inFlight: { readonly who: string; readonly reading: Observable<void> } | null = null;

  /** Applies an answer of `/auth/me` that somebody already has. Never fails. */
  settle(me: MeResponse): Observable<void> {
    if (this.session.getItem(IMPERSONATION_STATE_KEY)) return of(undefined);
    writeStaffAccess(this.session, me.access);

    const role = this.session.getCompanyRoleFromToken();
    const companyId = role ? this.session.getCompanyIdFromToken() : null;
    const companies = Array.isArray(me.companies) ? me.companies : [];
    if (writeKinds(this.session, companies)) markAccessChanged();
    const current = companies.find((company) => company.companyId === companyId);
    if (!companyId || !current || current.role === role) return of(undefined);

    return this.companySelection.select(companyId, silent()).pipe(
      tap(() => {
        this.session.setItem('userCompanies', JSON.stringify(companies));
        if (this.session.getItem('selectedCompanyId') === companyId) {
          this.session.setItem('selectedRole', current.role);
        }
        markAccessChanged();
        roleRenewals.update((renewals) => renewals + 1);
      }),
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  /** Before the first page of a company: reads the access of the team if it is not in the session. */
  ensure(): Observable<void> {
    return this.access.isUnread() ? this.read() : of(undefined);
  }

  /** The server refused a route: reads again and leaves the page if the person lost it. */
  refresh(): Observable<void> {
    return this.read().pipe(tap(() => this.leaveIfRefused()));
  }

  /** Reads again in the background and stays on the page: nothing that is open is lost. */
  reread(): Observable<void> {
    return this.read();
  }

  private read(): Observable<void> {
    const who = sessionIdentity(this.session);
    if (this.inFlight?.who === who) return this.inFlight.reading;
    if (this.session.getItem(IMPERSONATION_STATE_KEY)) return of(undefined);
    const reading: Observable<void> = defer(() =>
      whileSameSession(this.session, () =>
        this.http.get<MeResponse>(`${environment.apiUrl}/auth/me`, { context: silent() }),
      ),
    ).pipe(
      switchMap((me) => this.settle(me)),
      timeout(READ_LIMIT_MS),
      catchError(() => of(undefined)),
      defaultIfEmpty(undefined),
      finalize(() => {
        if (this.inFlight?.reading === reading) this.inFlight = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.inFlight = { who, reading };
    return reading;
  }

  private leaveIfRefused(): void {
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route) {
      const guards = (route.routeConfig?.canActivate ?? []).filter(isRoleGuard);
      if (guards.some((guard) => !this.access.admits(guard.access))) {
        void this.router.navigateByUrl(this.access.home());
        return;
      }
      route = route.firstChild;
    }
  }
}
