import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgOptimizedImage } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { LoginService } from '../../services/loginService';
import { LOGIN_ERROR_GOOGLE, LOGIN_ERROR_PARAM } from '../oauth-success/oauth-success';
import { LOGIN_MODE_PARAM, SIGNUP_MODE, SIGNUP_QUERY } from './login-mode';

@Component({
  selector: 'app-google-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, RouterModule],
  templateUrl: './google-login.html',
  styleUrl: './google-login.css',
})
export class GoogleLogin {
  private readonly loginService = inject(LoginService);
  private readonly route = inject(ActivatedRoute);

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

  /** `/oauth-success` failed and came back here: say so instead of a silent reload. */
  protected readonly googleFailed = computed(
    () => this.query().get(LOGIN_ERROR_PARAM) === LOGIN_ERROR_GOOGLE,
  );

  protected readonly signupQuery = SIGNUP_QUERY;

  protected continueWithGoogle(): void {
    if (this.isRedirecting()) {
      return;
    }

    this.isRedirecting.set(true);
    this.loginService.loginWithGoogle();
  }
}
