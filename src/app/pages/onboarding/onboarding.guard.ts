import { Injector, inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { EmptyError, Observable, map, catchError, of, switchMap, throwIfEmpty } from 'rxjs';
import { OnboardingService } from './onboarding.service';
import { AuthService } from '../../services/auth.service';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { SessionService } from '../../services/session.service';
import {
  INVITE_REGISTRATION_ROUTE,
  LOGIN_ERROR_INVITE,
  LOGIN_ERROR_UNREAD,
  UnfinishedInviteService,
  inviteRefused,
} from '../../services/unfinished-invite.service';
import { homeRouteForRole } from '../../utils/home-route';
import { LOGIN_ERROR_PARAM } from '../oauth-success/oauth-success';

export const onboardingGuard: CanActivateFn = () => {
  const onboardingService = inject(OnboardingService);
  const router = inject(Router);
  const sessionService = inject(SessionService);

  // PLATFORM_ADMIN operates above the tenant model — never gated by
  // onboarding, even if companies=[]. Short-circuit before touching
  // onboardingService.loadState() to avoid a needless HTTP round-trip.
  if (sessionService.isPlatformAdmin()) {
    return true;
  }

  if (sessionService.isOnboardingCompleted()) {
    return true;
  }

  if (onboardingService.isCompleted()) {
    return true;
  }

  const toOnboarding = router.createUrlTree(['/onboarding']);
  const resumeInvite = inviteResumer();

  return onboardingService.loadState().pipe(
    // Fail-closed: se não conseguimos confirmar que onboarding foi concluído
    // (ex: /v1/onboarding retorna 404 pra user sem row em `onboardings`, ou
    // rede falha), redireciona pra /onboarding. Deixar passar aqui manda o
    // user pra dashboard mudo com 400/403 em cada endpoint.
    catchError(() => of({ isCompleted: false })),
    switchMap((state) =>
      state.isCompleted
        ? of(true)
        : resumeInvite().pipe(map((to) => (to === 'none' ? toOnboarding : to === 'joined' || to))),
    ),
  );
};

/**
 * F5 no meio do cadastro de um convite: volta para ELE, nunca para "crie a sua empresa". `none` =
 * ninguém convidou; `joined` = terminou em outra aba e esta já está na empresa; senão, para onde ir.
 */
function inviteResumer(): () => Observable<UrlTree | 'none' | 'joined'> {
  const router = inject(Router);
  const session = inject(SessionService);
  // Pedidos só aqui: quem já terminou o cadastro não precisa de nenhum dos dois.
  const injector = inject(Injector);

  const toLogin = (erro?: string) =>
    router.createUrlTree(['/login'], erro ? { queryParams: { [LOGIN_ERROR_PARAM]: erro } } : {});
  // Vazio = a sessão mudou com o pedido no ar; sem token = ela acabou. Não é falha do convite.
  const sessionIsGone = (error: unknown) => error instanceof EmptyError || !session.getToken();

  return () => {
    const invites = injector.get(UnfinishedInviteService);
    // A credencial guardada pode ter vencido, ou ser de outra pessoa: o servidor dá uma nova.
    injector.get(InviteOnboardingTokenStore).clear();
    return injector
      .get(AuthService)
      .getMe()
      .pipe(
        switchMap((me): Observable<UrlTree | 'none' | 'joined'> => {
          const invite = invites.of(me);
          if (!invite) return of('none');
          return invites.open(invite).pipe(
            map((opens) => (opens ? router.createUrlTree([INVITE_REGISTRATION_ROUTE]) : 'joined')),
            catchError((error: unknown) => {
              if (!inviteRefused(error)) throw error;
              // Como no login: sem o convite não sobra sessão que sirva para alguma tela.
              session.clear();
              return of(toLogin(LOGIN_ERROR_INVITE));
            }),
          );
        }),
        throwIfEmpty(),
        catchError((error: unknown) =>
          of(toLogin(sessionIsGone(error) ? undefined : LOGIN_ERROR_UNREAD)),
        ),
      );
  };
}

export const onboardingCompleteGuard: CanActivateFn = () => {
  const onboardingService = inject(OnboardingService);
  const router = inject(Router);
  const sessionService = inject(SessionService);

  /*
   * PLATFORM_ADMIN must never render the onboarding page.
   *
   * FIX-0579 — the destination is /admin, not /dashboard. Sending them to
   * /dashboard worked until that route acquired roleGuard(['OWNER','MANAGER']):
   * a platform admin with no company role has a null company role, so the
   * dashboard refuses him and forwards to /admin anyway. It terminated, so it
   * was never a loop - but the first hop landed on a route that refuses the same
   * user, which is the invariant asserted in
   * app.routes.redirect-termination.spec.ts. One hop, no bounce.
   */
  if (sessionService.isPlatformAdmin()) {
    return router.createUrlTree(['/admin']);
  }

  // Onde o papel mora: o motorista que cai em /onboarding por um link velho vai para o
  // painel dele, nao para um /dashboard que o roleGuard desviaria com um aviso.
  const home = homeRouteForRole(sessionService.getCompanyRoleFromToken());

  if (sessionService.isOnboardingCompleted()) {
    return router.createUrlTree([home]);
  }

  if (onboardingService.isCompleted()) {
    return router.createUrlTree([home]);
  }

  const resumeInvite = inviteResumer();

  return onboardingService.loadState().pipe(
    // `/v1/onboarding` que falha conta como "não concluído", e não abre a página sozinho: antes vem
    // o convite pela metade. Só quem não tem convite cria a empresa. Convite recusado ou
    // `/auth/me` que não respondeu vai para o login, com o motivo.
    catchError(() => of({ isCompleted: false })),
    switchMap((state) => {
      if (state.isCompleted) return of(router.createUrlTree([home]));
      return resumeInvite().pipe(
        map((to) => {
          if (to === 'none') return true;
          if (to !== 'joined') return to;
          return router.createUrlTree([homeRouteForRole(sessionService.getCompanyRoleFromToken())]);
        }),
      );
    }),
  );
};
