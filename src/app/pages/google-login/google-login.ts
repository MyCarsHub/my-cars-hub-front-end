import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IMAGE_LOADER, type ImageLoaderConfig, NgOptimizedImage } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { LoginService } from '../../services/loginService';
import { holdDarkWhileAlive } from '../../services/theme.service';
import { LOGIN_ERROR_GOOGLE, LOGIN_ERROR_PARAM } from '../oauth-success/oauth-success';
import { LOGIN_ERROR_INVITE, LOGIN_ERROR_UNREAD } from '../../services/unfinished-invite.service';
import { SessionService } from '../../services/session.service';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { DRIVER_PLAN, PLAN_PRICES } from '../landing/landing-plans';
import {
  DRIVER_PROFILE,
  DRIVER_SIGNUP_OPEN,
  LOGIN_MODE_PARAM,
  SIGNUP_MODE,
  SIGNUP_PROFILE_KEY,
  SIGNUP_PROFILE_PARAM,
  SIGNUP_QUERY,
} from './login-mode';

/** What each sign-up promises: the rental company's trial, or the driver's trial and then his plan. */
const RENTAL_SIGNUP = {
  title: `Comece seus ${PLAN_PRICES.trialDays} dias grátis`,
  intro: 'Use sua conta Google, sem cartão. Depois você cadastra a empresa.',
};
const DRIVER_SIGNUP = {
  title: `Comece seus ${DRIVER_PLAN.trialDays} dias grátis`,
  intro: `Use sua conta Google, sem cartão. Depois, o plano é R$ ${formatPtBrMoney(DRIVER_PLAN.monthlyCents)} por mês.`,
};

/** What `?erro=` says. An unknown code says nothing: the URL never writes on this page. */
const FAILURES: ReadonlyMap<string, string> = new Map([
  [LOGIN_ERROR_GOOGLE, 'Não foi possível entrar com o Google. Tente de novo.'],
  [LOGIN_ERROR_INVITE, 'Este convite não pode mais ser aberto. Peça um novo a quem convidou você.'],
  [LOGIN_ERROR_UNREAD, 'Não conseguimos carregar seus dados. Confira sua conexão e entre de novo.'],
]);

/**
 * The large car. `app-car-image` stops at 960 px and frames the car for cards; here it is the
 * scene, up to 1900 px. Same rule as there: new artwork goes in a new folder, never over the old.
 */
const CAR = '/cars/hero/v1/sedan-white-three-quarter-light';

function imageFile({ src, width }: ImageLoaderConfig): string {
  return src === CAR ? `${CAR}-${width ?? 960}.webp` : src;
}

@Component({
  selector: 'app-google-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, RouterModule],
  providers: [{ provide: IMAGE_LOADER, useValue: imageFile }],
  templateUrl: './google-login.html',
  styleUrl: './google-login.css',
  host: { '(window:pageshow)': 'pageShown($event)' },
})
export class GoogleLogin {
  private readonly loginService = inject(LoginService);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionService);

  protected readonly car = CAR;

  /** The car drives in once its file is here: before that there is nothing to move. */
  protected readonly carReady = signal(false);

  protected readonly isRedirecting = signal(false);

  /**
   * Read from the live query map, not the snapshot: "Já tem conta? Entrar" and its opposite
   * link stay on `/login`, so the component is reused and only the query changes.
   */
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  private readonly driverOpen = inject(DRIVER_SIGNUP_OPEN);

  /**
   * Sign-up mode: the buttons of the public pages send `?modo=cadastro`; the driver's page also
   * says who is coming. Whoever gives up at Google comes back only with `?erro=google`: the choice
   * the driver made is the one kept in this tab. `null` = log-in.
   */
  protected readonly signup = computed(() => {
    const query = this.query();
    if (query.get(LOGIN_MODE_PARAM) === SIGNUP_MODE) {
      const driver = this.driverOpen && query.get(SIGNUP_PROFILE_PARAM) === DRIVER_PROFILE;
      return driver ? DRIVER_SIGNUP : RENTAL_SIGNUP;
    }
    const back = this.driverOpen && query.get(LOGIN_ERROR_PARAM) === LOGIN_ERROR_GOOGLE;
    return back && this.session.getItem(SIGNUP_PROFILE_KEY) === DRIVER_PROFILE
      ? DRIVER_SIGNUP
      : null;
  });

  /** Somewhere failed and came back here: say why instead of a silent reload. */
  protected readonly failure = computed(
    () => FAILURES.get(this.query().get(LOGIN_ERROR_PARAM) ?? '') ?? null,
  );

  protected readonly signupQuery = SIGNUP_QUERY;

  constructor() {
    holdDarkWhileAlive();
  }

  /**
   * "Back" from Google restores the page as it was left, with the button busy. Only then: on a
   * plain load `pageshow` can come after the tap, and the redirect is still on its way.
   */
  protected pageShown(event: PageTransitionEvent): void {
    if (event.persisted) this.isRedirecting.set(false);
  }

  protected continueWithGoogle(): void {
    if (this.isRedirecting()) {
      return;
    }

    this.isRedirecting.set(true);
    // The way back from Google does not carry the address of this page.
    if (this.signup() === DRIVER_SIGNUP) {
      this.session.setItem(SIGNUP_PROFILE_KEY, DRIVER_PROFILE);
    } else {
      this.session.removeItem(SIGNUP_PROFILE_KEY);
    }
    this.loginService.loginWithGoogle();
  }
}
