import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EmptyError, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { SessionService } from '../../services/session.service';
import { INVITE_RESUME_STATE_KEY, PENDING_INVITE_TOKEN_KEY } from '../invites/invite-session';
import { PageLoader } from '../../components/page-loader/page-loader';
import { homeRouteForRole } from '../../utils/home-route';
import { CompanySelectionService } from '../../services/company-selection.service';
import { pickLoginCompany } from '../../services/company-role-priority';
import { AUTH_METHOD_KEY } from '../../services/conversion-events.service';
import type { Membership } from '../../types/membership.type';
import type { MeResponse } from '../../types/me-response.type';

/** The exchange is one small POST; past this the screen leaves for /login instead of spinning. */
const EXCHANGE_TIMEOUT_MS = 20_000;

/**
 * Query param the login screen reads to explain a failed Google sign-in. Before it, every
 * failure here (exchange error, timeout, no token, `/auth/me` error) went back to `/login`
 * in silence, and the person could not tell a failure from a page that simply reloaded.
 * The value is a fixed code, never the server message: nothing personal reaches the URL.
 */
export const LOGIN_ERROR_PARAM = 'erro';
export const LOGIN_ERROR_GOOGLE = 'google';

interface OauthExchangeResponse {
  token: string;
}

/**
 * Callback do login OAuth. Recebe {@code ?code=} da URL, troca por JWT via
 * {@code POST /v1/auth/oauth-exchange} (o JWT NUNCA aparece na URL).
 *
 * Só o {@code ?code=} é aceito. O antigo fallback {@code ?token=<JWT>} foi removido
 * (auditoria de segurança 29/11, M1): ele permitia login CSRF, porque qualquer um podia
 * mandar a vítima para {@code /oauth-success?token=<JWT do atacante>}. O back-end
 * (`OauthGoogleController`) só redireciona com {@code ?code=}.
 */
@Component({
  selector: 'app-oauth-success',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageLoader],
  templateUrl: './oauth-success.html',
})
export class OauthSuccess implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly sessionService = inject(SessionService);
  private readonly companySelection = inject(CompanySelectionService);
  private readonly http = inject(HttpClient);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const code = params.get('code');

    if (code) {
      this.exchangeCodeForToken(code);
      return;
    }

    this.router.navigate(['/login']);
  }

  private exchangeCodeForToken(code: string): void {
    this.http
      .post<OauthExchangeResponse>(`${environment.apiUrl}/auth/oauth-exchange`, { code })
      // The code is single-use, so there is no retry to offer here: a call that never answers
      // must end on the login screen, not on this spinner.
      .pipe(timeout(EXCHANGE_TIMEOUT_MS))
      .subscribe({
        next: (res) => {
          if (!res?.token) {
            this.failToLogin();
            return;
          }
          this.completeLogin(res.token);
        },
        error: () => {
          this.sessionService.clear();
          this.failToLogin();
        },
      });
  }

  private completeLogin(token: string): void {
    // Read BEFORE the wipe: `clear()` takes sessionStorage down wholesale.
    const pendingInvite = this.sessionService.getItem(PENDING_INVITE_TOKEN_KEY);

    // Idem para o que a sessão que CAIU deixou (`SessionService.clearForExpiry`): os rascunhos
    // do Novo aluguel e a tela para onde voltar.
    const restoreKept = this.sessionService.preserveAcrossRelogin();

    // Wipe any leftover state from a previous login (companies=[], selectedCompanyId,
    // onboardingCompleted=false, etc). Sem isso, um relogin depois de trocar de
    // usuário/onboarding herda cache velho e o user cai num dashboard 403 mudo.
    this.sessionService.clear();
    this.sessionService.setToken(token);
    // Depois do wipe: o `sign_up` do GA4 le daqui o `method` se o cadastro terminar nesta sessao.
    this.sessionService.setItem(AUTH_METHOD_KEY, 'google');
    restoreKept();

    // Invite flow: this login exists only to accept an invitation. `/auth/me` is skipped
    // on purpose — the invitee has no company yet (it would bounce them to /onboarding),
    // and the accept response is what supplies the company-scoped token.
    if (pendingInvite) {
      this.sessionService.setItem(PENDING_INVITE_TOKEN_KEY, pendingInvite);
      // The stashed token is all `/convite` needs; the resume flag tells it this Google
      // login was its own, so it finishes with `accept-as-member` instead of asking again.
      this.router.navigate(['/convite'], {
        replaceUrl: true,
        state: { [INVITE_RESUME_STATE_KEY]: true },
      });
      return;
    }

    this.authService.getMe().subscribe({
      next: (user) => {
        // A sessão tinha caído no meio de uma tela: o MESMO usuário volta para ela. Lido antes
        // do desvio do PLATFORM_ADMIN, que também perdia o rascunho (21/11).
        const back = this.sessionService.takeReturnUrl(this.sessionService.getUserId());
        // PLATFORM_ADMIN operates above the tenant model — bypass onboarding
        // entirely even if companies=[]. Keeps admins out of the tenant setup
        // flow that would otherwise 400/403 on every step.
        if (user.systemRole === 'PLATFORM_ADMIN') {
          if (back) {
            this.router.navigateByUrl(back);
            return;
          }
          this.router.navigate(['/dashboard']);
          return;
        }
        // Invite accepted and registration left halfway, with no other company to open: the
        // person goes back to THAT registration, never to "create your company" (FIX-1096).
        const unfinished = this.inviteToFinish(user);
        if (unfinished) {
          this.finishInvite(unfinished);
          return;
        }
        // Derive onboarding state DIRECTLY from the emitted /auth/me response,
        // not from sessionStorage. Guarantees no race between writeSession()
        // side-effects and this read.
        //
        // Prefer the explicit BE flag (BE PR #30, BUG-15 fix). Fall back to
        // the legacy `companies.length > 0` derivation if the field is
        // missing (deploy skew: FE ahead of BE).
        const explicitFlag = user.hasCompletedOnboarding;
        const derivedFlag = (user.companies?.length ?? 0) > 0;
        const isCompleted = explicitFlag ?? derivedFlag;
        // A casa do papel: o motorista abre o app no painel dele, nao num /dashboard que o
        // roleGuard desviaria com um aviso de "area exclusiva".
        const home = homeRouteForRole(this.sessionService.getCompanyRoleFromToken());
        if (isCompleted && back) {
          this.router.navigateByUrl(back);
          return;
        }
        this.router.navigate([isCompleted ? home : '/onboarding']);
      },
      error: (error: unknown) => {
        // Vazio = a sessão mudou com o `/auth/me` no ar: a de agora não é desta tela limpar.
        if (!(error instanceof EmptyError)) this.sessionService.clear();
        this.failToLogin();
      },
    });
  }

  /**
   * The invite whose registration opens. With two, the same rule as the login: the highest role,
   * then the oldest; the other one waits in the list of companies ("Concluir cadastro").
   */
  private inviteToFinish(user: MeResponse): Membership | undefined {
    if ((user.companies?.length ?? 0) > 0) return undefined;
    const unfinished = (user.memberships ?? []).filter((m) => m.status === 'ONBOARDING');
    return pickLoginCompany(unfinished, user.defaultCompanyId);
  }

  private finishInvite(invite: Membership): void {
    this.companySelection.selectDetailed(invite.companyId).subscribe({
      next: (outcome) => {
        if (outcome.kind === 'INVITE_ONBOARDING') {
          this.router.navigate(['/convite/cadastro'], { replaceUrl: true });
          return;
        }
        // Finished somewhere else in the meantime: the token is already the one of the company.
        this.router.navigate([homeRouteForRole(this.sessionService.getCompanyRoleFromToken())]);
      },
      error: (error: unknown) => {
        if (!(error instanceof EmptyError)) this.sessionService.clear();
        this.failToLogin();
      },
    });
  }

  /** Back to the login screen WITH the reason, so it can say the sign-in failed. */
  private failToLogin(): void {
    this.router.navigate(['/login'], {
      queryParams: { [LOGIN_ERROR_PARAM]: LOGIN_ERROR_GOOGLE },
      replaceUrl: true,
    });
  }
}
