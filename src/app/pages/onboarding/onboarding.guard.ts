import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map, catchError, of, switchMap } from 'rxjs';
import { OnboardingService } from './onboarding.service';
import { AuthService } from '../../services/auth.service';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { SessionService } from '../../services/session.service';
import {
  INVITE_REGISTRATION_ROUTE,
  UnfinishedInviteService,
} from '../../services/unfinished-invite.service';
import { homeRouteForRole } from '../../utils/home-route';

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

  // F5 no meio do cadastro de um convite: volta para ELE, nunca para "crie a sua empresa".
  const toInvite = router.createUrlTree([INVITE_REGISTRATION_ROUTE]);
  if (inject(InviteOnboardingTokenStore).has()) {
    return toInvite;
  }

  const authService = inject(AuthService);
  const invites = inject(UnfinishedInviteService);
  const toOnboarding = router.createUrlTree(['/onboarding']);
  const openInvite = () =>
    authService.getMe().pipe(
      switchMap((me) => {
        const invite = invites.of(me);
        if (!invite) return of(toOnboarding);
        return invites.open(invite).pipe(map((opens) => (opens ? toInvite : true)));
      }),
    );

  return onboardingService.loadState().pipe(
    // Fail-closed: se não conseguimos confirmar que onboarding foi concluído
    // (ex: /v1/onboarding retorna 404 pra user sem row em `onboardings`, ou
    // rede falha), redireciona pra /onboarding. Deixar passar aqui manda o
    // user pra dashboard mudo com 400/403 em cada endpoint.
    catchError(() => of({ isCompleted: false })),
    switchMap((state) => (state.isCompleted ? of(true) : openInvite())),
    catchError(() => of(toOnboarding)),
  );
};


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

  return onboardingService.loadState().pipe(
    map((state) => {
      if (state.isCompleted) {
        return router.createUrlTree([home]);
      }
      return true;
    }),
    // Aqui manter fail-open é OK: rota é /onboarding, deixar passar quando
    // /v1/onboarding falhar significa "vamos deixar o user tentar o
    // onboarding". O oposto (redirecionar pra /dashboard mudo) é pior.
    catchError(() => of(true)),
  );
};
