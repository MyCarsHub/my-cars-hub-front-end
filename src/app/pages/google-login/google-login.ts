import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IMAGE_LOADER, type ImageLoaderConfig, NgOptimizedImage } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { LoginService } from '../../services/loginService';
import { holdDarkWhileAlive } from '../../services/theme.service';
import { LOGIN_ERROR_GOOGLE, LOGIN_ERROR_PARAM } from '../oauth-success/oauth-success';
import { LOGIN_ERROR_INVITE, LOGIN_ERROR_UNREAD } from '../../services/unfinished-invite.service';
import { LOGIN_MODE_PARAM, SIGNUP_MODE, SIGNUP_QUERY } from './login-mode';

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

  /** Sign-up mode: the landing's "Começar 14 dias grátis" buttons send `?modo=cadastro`. */
  protected readonly signup = computed(() => this.query().get(LOGIN_MODE_PARAM) === SIGNUP_MODE);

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
    this.loginService.loginWithGoogle();
  }
}
