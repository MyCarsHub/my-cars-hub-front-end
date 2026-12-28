import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { EMPTY, Observable, catchError, finalize, map, switchMap, timeout } from 'rxjs';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import type { MembershipsResponse } from '../types/membership.type';
import type { UserCompanies } from '../types/user-companies';
import { AccessSyncService } from './access-sync.service';
import { pickLoginCompany } from './company-role-priority';
import { CompanySelectionService } from './company-selection.service';
import { SILENT_HTTP_ERRORS } from './http-errors.context';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { MembershipsService } from './memberships.service';
import { NotificationService } from './notification.service';
import { sessionIdentity, whileSameSession } from './same-session';
import { SessionResetRegistry } from './session-reset.registry';
import { SessionService } from './session.service';

export const MEMBERSHIP_ENDED_PATH = '/acesso-encerrado';

const LIMIT_MS = 15_000;

export interface EndedMembership {
  readonly company: string | null;
  /** The person has other companies, and only a new login can open them. */
  readonly hasOthers: boolean;
}

const silent = (): HttpContext => new HttpContext().set(SILENT_HTTP_ERRORS, true);

/**
 * The company of the token took the person out (`COMPANY_MEMBERSHIP_NOT_ACTIVE`). Moves to another
 * active company and says it once; when there is none, or the server refuses the old token there
 * too, stops at a calm page with the way out.
 */
@Injectable({ providedIn: 'root' })
export class MembershipEndedService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly memberships = inject(MembershipsService);
  private readonly selection = inject(CompanySelectionService);
  private readonly accessSync = inject(AccessSyncService);
  private readonly layout = inject(LayoutStore);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  private readonly _ended = signal<EndedMembership | null>(null);
  readonly ended = this._ended.asReadonly();

  /** One page has many requests refused at the same time: the first one answers for all. */
  private handling: string | null = null;

  constructor() {
    inject(SessionResetRegistry).register(() => {
      this._ended.set(null);
      this.handling = null;
    });
  }

  handle(): void {
    if (this.session.getItem(IMPERSONATION_STATE_KEY)) return;
    if (this._ended()) return this.showPage();
    const who = sessionIdentity(this.session);
    const left = this.session.getCompanyIdFromToken();
    if (!left || this.handling === who) return;
    this.handling = who;

    whileSameSession(this.session, () =>
      this.http.get<MembershipsResponse>(`${environment.apiUrl}/auth/memberships`, {
        context: silent(),
      }),
    )
      .pipe(
        timeout(LIMIT_MS),
        switchMap((answer) => this.move(left, answer)),
        catchError((error: unknown) => {
          // Somebody else is here now, or the server did not answer: the next refusal tries again.
          const refused =
            error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500;
          if (refused && sessionIdentity(this.session) === who) this.stop(this.knownOthers(left));
          return EMPTY;
        }),
        finalize(() => {
          if (this.handling === who) this.handling = null;
        }),
      )
      .subscribe();
  }

  private move(left: string, answer: MembershipsResponse): Observable<void> {
    const listed = Array.isArray(answer?.memberships) ? answer.memberships : [];
    const active = listed.filter(({ status }) => status === 'ACTIVE');
    // A late refusal of the company the person already left: the one of now is fine.
    if (active.some(({ companyId }) => companyId === left)) return EMPTY;

    this.memberships.seedFromMe(answer);
    const next = pickLoginCompany(active, answer?.defaultCompanyId);
    if (!next) {
      this.stop(false);
      return EMPTY;
    }
    const from = this.companyName();
    return this.selection.select(next.companyId, silent()).pipe(
      timeout(LIMIT_MS),
      switchMap(() => this.accessSync.ensure()),
      map(() => {
        this.forget(left);
        this.layout.enterCreatedCompany(
          {
            id: next.companyId,
            name: next.companyName,
            role: next.role,
            initial: next.companyName.charAt(0).toUpperCase() || 'C',
          },
          true,
        );
        // After the switch, which clears the notices of the company that was left.
        this.notifications.push(
          'warning',
          `Você não tem mais acesso a ${from ?? 'essa empresa'}. Agora você está em ${next.companyName}.`,
          10_000,
        );
      }),
    );
  }

  private stop(hasOthers: boolean): void {
    this._ended.set({ company: this.companyName(), hasOthers });
    // The page says it all: what the refused requests left on the screen would only repeat it.
    for (const { id } of this.notifications.notifications()) this.notifications.dismiss(id);
    this.showPage();
  }

  private showPage(): void {
    void this.router.navigateByUrl(MEMBERSHIP_ENDED_PATH, { replaceUrl: true });
  }

  private companyName(): string | null {
    return this.session.getItem('selectedCompanyName') || null;
  }

  private storedCompanies(): UserCompanies[] {
    try {
      const stored: unknown = JSON.parse(this.session.getItem('userCompanies') ?? '[]');
      return Array.isArray(stored) ? (stored as UserCompanies[]) : [];
    } catch {
      return [];
    }
  }

  private knownOthers(left: string): boolean {
    return this.storedCompanies().some(({ companyId }) => companyId !== left);
  }

  private forget(left: string): void {
    const kept = this.storedCompanies().filter(({ companyId }) => companyId !== left);
    this.session.setItem('userCompanies', JSON.stringify(kept));
  }
}

/** The page only exists for who has just lost the company. A reload asks the server again. */
export const membershipEndedGuard: CanActivateFn = () =>
  inject(MembershipEndedService).ended() !== null || inject(Router).createUrlTree(['/dashboard']);
