import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defaultIfEmpty, map, of, switchMap, tap, throwIfEmpty, timeout } from 'rxjs';
import { MeResponse } from '../types/me-response.type';
import { UserCompanies } from '../types/user-companies';
import { environment } from '../../environments/environment';
import { SessionService } from './session.service';
import { LoggerService } from './logger.service';
import { ImpersonationService } from './impersonation.service';
import { TenantCachesService } from './tenant-caches.service';
import { MembershipsService } from './memberships.service';
import { pickLoginCompany } from './company-role-priority';
import { markFeaturesChanged } from './features-session';
import { whileSameSession } from './same-session';
import { AccessSyncService } from './access-sync.service';
import { writeStaffAccess } from './staff-access-session';

/** Quanto a primeira navegação espera o `/auth/me` de `refreshFeaturesOnce` antes de seguir. */
export const FEATURES_REFRESH_TIMEOUT_MS = 3000;

interface TokenResponse {
    token: string;
    kind?: 'ACCESS' | 'INVITE_ONBOARDING';
}

/**
 * Shape of POST /onboarding/finish success response. Duplicated here to avoid
 * a circular import with the onboarding feature module — the actual interface
 * lives in `pages/onboarding/onboarding.service.ts`.
 */
export interface OnboardingFinishSessionPayload {
    token?: string;
    companyId?: string;
    companyName?: string;
    role?: string;
}

@Injectable({
    providedIn: 'root',
})
export class AuthService {
    private sessionService = inject(SessionService);
    private tenantCaches = inject(TenantCachesService);
    private logger = inject(LoggerService);
    private impersonation = inject(ImpersonationService);
    private memberships = inject(MembershipsService);
    private accessSync = inject(AccessSyncService);

    /** `features` já foi lido do servidor nesta carga da página (login ou `refreshFeaturesOnce`). */
    private featuresFresh = false;

    constructor(private httpClient: HttpClient) { }

    /**
     * FEAT-0573 — uma liberação abre um recurso para todos no servidor enquanto a aba segue
     * logada, e `features` só era gravado no login: quem já estava dentro continuava sem o
     * recurso até sair e entrar. Uma vez por carga da página, relê SÓ `features` do
     * `/auth/me`. Não chama `writeSession`, que escolheria a empresa de novo. Na sessão de
     * suporte não faz nada (as chaves ficam congeladas). Falha ou demora = segue com o que
     * já está na sessão.
     */
    refreshFeaturesOnce(): Observable<void> {
        if (this.featuresFresh || this.impersonation.active()) return of(undefined);
        this.featuresFresh = true;
        return this.readMe().pipe(
            tap((user) => {
                if (this.impersonation.active()) return;
                this.sessionService.setItem(
                    'features',
                    JSON.stringify(Array.isArray(user.features) ? user.features : []),
                );
                markFeaturesChanged();
            }),
            // O acesso da equipe e o papel podem ter mudado desde o login: mesma resposta, mesmo limite.
            switchMap((user) => this.accessSync.settle(user)),
            // Resposta descartada também libera a navegação: a guarda espera um valor.
            defaultIfEmpty(undefined),
            timeout(FEATURES_REFRESH_TIMEOUT_MS),
            catchError(() => of(undefined)),
        );
    }

    /** `/auth/me` do token de agora. Se a sessão mudar no caminho, termina sem valor e sem gravar. */
    private readMe(): Observable<MeResponse> {
        return whileSameSession(this.sessionService, () =>
            this.httpClient.get<MeResponse>(`${environment.apiUrl}/auth/me`),
        );
    }

    getMe(): Observable<MeResponse> {
        return this.readMe()
            .pipe(
                tap((user) => this.writeSession(user)),
                switchMap((user) => {
                    const selectedId = this.sessionService.getItem('selectedCompanyId');
                    if (!selectedId) return of(user);
                    // Sem a mesma trava, o token da empresa que chega depois do "Sair" entraria de
                    // novo na conta.
                    return whileSameSession(this.sessionService, () => this.httpClient
                        .post<TokenResponse>(
                            `${environment.apiUrl}/auth/select-company/${selectedId}`,
                            {},
                        ))
                        .pipe(
                            tap((res) => {
                                // An INVITE_ONBOARDING token is not a session: never in this slot.
                                if (res?.token && res.kind !== 'INVITE_ONBOARDING') {
                                    this.sessionService.setToken(res.token);
                                }
                            }),
                            // A primeira página da equipe precisa do acesso da empresa que abriu.
                            switchMap(() => this.accessSync.ensure()),
                            map(() => user),
                        );
                }),
                // Quem começa uma sessão espera por ela: terminar em silêncio deixaria a tela carregando.
                throwIfEmpty(),
            );
    }

    /**
     * Same session writes as getMe() but SKIPS the /auth/select-company/{id}
     * token swap. Use when the caller already holds a company-scoped JWT
     * (e.g. onboarding finish() returns one) and re-swapping would either
     * discard that token or, if the user has multiple companies, silently
     * switch tenant to whatever getMe's OWNER-first default picks.
     */
    hydrateSession(): Observable<MeResponse> {
        return this.readMe().pipe(tap((user) => this.writeSession(user)));
    }

    /**
     * Persist session state directly from the /onboarding/finish response,
     * skipping the /auth/me round trip. Called BEFORE hydrateSession() so
     * that the layout store can read a populated `userCompanies` even if
     * /auth/me later returns companies=[] due to Supabase session-pooler
     * read-your-writes lag (the finish commit may not be visible to the
     * connection that serves /me). Idempotent, synchronous, no HTTP.
     */
    applyFinishResponse(
        response: OnboardingFinishSessionPayload | null | undefined,
        kind?: UserCompanies['kind'],
    ): void {
        if (!response) return;

        if (response.token) {
            this.sessionService.setToken(response.token);
        }

        if (response.companyId) {
            const role = (response.role as UserCompanies['role']) ?? 'OWNER';
            const company: UserCompanies = {
                companyId: response.companyId,
                companyName: response.companyName ?? '',
                role,
                ...(kind && { kind }),
            };
            this.sessionService.setItem('userCompanies', JSON.stringify([company]));
            this.sessionService.setItem('selectedCompanyId', company.companyId);
            this.sessionService.setItem('selectedCompanyName', company.companyName);
            this.sessionService.setItem('selectedRole', company.role);
            this.sessionService.setOnboardingCompleted(true);
        }
    }

    private writeSession(user: MeResponse): void {
        const companiesFromMe: UserCompanies[] = user.companies ?? [];

        this.sessionService.setItem('id', user.id ?? '');
        // Numa aba compartilhada, o que a sessão que CAIU de OUTRO usuário deixou (rascunhos,
        // "voltar para") não fica para quem entrou agora. Vale para o login OAuth e o por senha.
        this.sessionService.dropOtherUsersLeftovers(user.id ?? null);
        this.sessionService.setItem('name', user.name ?? '');
        this.sessionService.setItem('email', user.email ?? '');
        this.sessionService.setItem('systemRole', user.systemRole ?? 'USER');
        // FEAT-0573 — `features` só vem do /auth/me; ausente/nulo = nada liberado. Gravado
        // cru aqui; quem lê é o `FeatureFlagsService`, que só existe no código preguiçoso.
        this.sessionService.setItem(
            'features',
            JSON.stringify(Array.isArray(user.features) ? user.features : []),
        );
        markFeaturesChanged();
        this.featuresFresh = true;
        writeStaffAccess(this.sessionService, user.access);

        // Defensive: if /auth/me returns companies=[] but session already has
        // entries (typically written by applyFinishResponse right after
        // /onboarding/finish), preserve them. This guards against Supabase
        // session-pooler read-your-writes lag where /me is served from a
        // connection that hasn't yet observed the finish transaction.
        const existingRaw = this.sessionService.getItem('userCompanies');
        let existing: UserCompanies[] = [];
        if (existingRaw) {
            try {
                const parsed = JSON.parse(existingRaw) as unknown;
                if (Array.isArray(parsed)) existing = parsed as UserCompanies[];
            } catch {
                existing = [];
            }
        }
        const companies =
            companiesFromMe.length === 0 && existing.length > 0 ? existing : companiesFromMe;

        // PLATFORM_ADMIN never goes through onboarding — they operate above
        // the tenant model. Force the flag true regardless of companies list
        // so guards / oauth-success never bounce them to /onboarding.
        //
        // BUG-15 resolved by BE PR #30: /auth/me now exposes the explicit
        // `hasCompletedOnboarding` flag. We use it as source of truth when
        // present. The legacy `companies.length > 0` derivation is kept as a
        // defensive fallback so a deploy skew (FE ahead of BE) doesn't loop
        // returning users into onboarding. Remove the fallback once BE #30
        // is guaranteed live in every environment.
        const isPlatformAdmin = user.systemRole === 'PLATFORM_ADMIN';
        const explicitFlag = user.hasCompletedOnboarding;
        const derivedFlag = companies.length > 0;
        if (explicitFlag === undefined || explicitFlag === null) {
            this.logger.warn(
                '[auth] /auth/me did not return `hasCompletedOnboarding`; falling back to companies-length derivation. Likely FE/BE deploy skew.',
            );
        }
        const isCompleted = isPlatformAdmin || (explicitFlag ?? derivedFlag);
        this.sessionService.setOnboardingCompleted(isCompleted);

        // Tour guiado — mesma mecânica do flag acima, com uma diferença que
        // importa: quando o backend NÃO envia o campo (deploy skew, o endpoint
        // ainda não está em produção), não escrevemos `false` por cima de um
        // `true` que a própria sessão gravou ao concluir o tour. Sobrescrever
        // reabriria o balão na cara de quem acabou de fechá-lo em qualquer
        // re-hidratação de sessão.
        const seenTour = user.hasSeenTour;
        if (seenTour === undefined || seenTour === null) {
            if (this.sessionService.getItem('tourSeen') === null) {
                this.sessionService.setTourSeen(false);
            }
        } else {
            this.sessionService.setTourSeen(seenTour);
        }

        this.sessionService.setItem('userCompanies', JSON.stringify(companies));
        this.memberships.seedFromMe(user);
        // Do NOT persist `user.document` — CPF/CNPJ is PII. Any consumer that
        // needs it must fetch /auth/me on demand and hold it in component memory.

        // getMe() runs when a session STARTS (login, oauth-success, the guard on a tab with no
        // session). There the role priority decides: OWNER > MANAGER > DRIVER. The backend's
        // `defaultCompanyId` only breaks ties inside that top role — it no longer lets a
        // driver/manager profile used last pull an owner out of their own company. A manual
        // switch during the session goes through select-company and is never re-decided here.
        const defaultCompany = pickLoginCompany(companies, user.defaultCompanyId);

        // Preserve any selection already made by applyFinishResponse if /me
        // couldn't offer a fresh default.
        const hasExistingSelection = !!this.sessionService.getItem('selectedCompanyId');
        if (defaultCompany && (!hasExistingSelection || companiesFromMe.length > 0)) {
            this.sessionService.setItem('selectedCompanyId', defaultCompany.companyId);
            this.sessionService.setItem('selectedCompanyName', defaultCompany.companyName);
            this.sessionService.setItem('selectedRole', defaultCompany.role);
        }
    }

    /**
     * Logout NÃO recarrega a página, então os serviços `providedIn: 'root'`
     * sobrevivem na mesma aba com o cache do usuário anterior. O polling para
     * primeiro (um tick em voo repopularia o contador); em seguida os caches
     * por empresa e a sessão de impersonação caem; o armazenamento vai por
     * último, e o gancho registrado nele repassa a mesma limpeza — de novo, e
     * agora também para as outras cinco quedas de sessão do app.
     */
    logout() {
        // As duas primeiras linhas são as MESMAS que `SessionService.clear()`
        // dispara via `SessionResetRegistry` — chamá-las aqui é redundante de
        // propósito (ambas idempotentes) para que o logout não dependa de um
        // gancho ter sido registrado. O que mudou é que os outros cinco
        // caminhos que zeram a sessão agora limpam o mesmo tanto, em vez de
        // deixarem impersonação e caches para trás.
        this.tenantCaches.dropForSessionEnd();
        this.impersonation.reset();
        this.sessionService.clear();
    }
}