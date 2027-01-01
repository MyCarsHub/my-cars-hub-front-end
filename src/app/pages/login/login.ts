import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { NgOptimizedImage } from '@angular/common';
import { Router } from '@angular/router';
import { EmptyError } from 'rxjs';
import { DefaultLoginLayout } from '../../components/layout/default-login-layout/default-login-layout';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { LoginService } from '../../services/loginService';
import { SessionService } from '../../services/session.service';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import {
  INVITE_REGISTRATION_ROUTE,
  UnfinishedInviteService,
} from '../../services/unfinished-invite.service';
import type { Membership } from '../../types/membership.type';
import { homeRouteForRole } from '../../utils/home-route';

const LOGIN_FAILED = 'Não foi possível entrar. Tente novamente.';

// Unrouted on purpose until FIX-0286 (e-mail sign-in): not dead code.
@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultLoginLayout,
    ReactiveFormsModule,
    NgOptimizedImage,
    AlertBanner,
    FormField,
    FieldControl,
  ],
  templateUrl: './login.html',
  styleUrls: ['./login.css'],
})
export class Login {
  private readonly router = inject(Router);
  private readonly loginService = inject(LoginService);
  private readonly sessionService = inject(SessionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly invites = inject(UnfinishedInviteService);
  private readonly onboardingToken = inject(InviteOnboardingTokenStore);

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly emailMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu e-mail.',
    email: 'Informe um e-mail válido.',
  };
  protected readonly passwordMessages: Readonly<Record<string, string>> = {
    required: 'Informe sua senha.',
    minlength: 'A senha deve ter pelo menos 6 caracteres.',
  };

  readonly loginForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required, Validators.minLength(6)]),
  });

  protected summitGoogle(): void {
    this.loginService.loginWithGoogle();
  }

  protected submit(): void {
    if (this.submitting()) return;
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      this.error.set('Verifique os campos destacados e tente novamente.');
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    clearServerErrors(this.loginForm);

    const { email, password } = this.loginForm.getRawValue();

    this.loginService.login(email ?? '', password ?? '').subscribe({
      next: (me) => {
        // Sobra de outro convite nesta aba: quem entrou agora pode não ser a mesma pessoa.
        this.onboardingToken.clear();
        // A sessão tinha caído no meio de uma tela: o MESMO usuário volta para ela.
        const back = this.sessionService.takeReturnUrl(this.sessionService.getUserId());
        // Convite aceito e cadastro pela metade: volta para ELE, como no login com o Google.
        const unfinished = me.systemRole === 'PLATFORM_ADMIN' ? undefined : this.invites.of(me);
        if (unfinished) {
          this.finishInvite(unfinished);
          return;
        }
        this.submitting.set(false);
        this.clearForm();
        const onboardingCompleted = this.sessionService.isOnboardingCompleted();
        const home = homeRouteForRole(this.sessionService.getCompanyRoleFromToken());
        if (onboardingCompleted && back) {
          this.router.navigateByUrl(back);
          return;
        }
        this.router.navigate([onboardingCompleted ? home : '/onboarding']);
      },
      error: (err: HttpErrorResponse) => this.handleError(err),
    });
  }

  private finishInvite(invite: Membership): void {
    this.invites.open(invite).subscribe({
      next: (opens) => {
        this.submitting.set(false);
        this.clearForm();
        if (opens) {
          this.router.navigate([INVITE_REGISTRATION_ROUTE], { replaceUrl: true });
          return;
        }
        this.router.navigate([homeRouteForRole(this.sessionService.getCompanyRoleFromToken())]);
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        // Vazio = a sessão mudou com o pedido no ar: a de agora não é desta tela limpar.
        if (!(error instanceof EmptyError)) this.sessionService.clear();
        // A senha estava certa: a recusa do convite não pode falar dela.
        this.error.set(LOGIN_FAILED);
      },
    });
  }

  /**
   * `errorInterceptor` deliberately skips 401 on `/auth/login` (a wrong password must not
   * clear the session or redirect), so this screen OWNS the feedback: without this handler
   * a wrong password produced no reaction at all.
   */
  private handleError(err: HttpErrorResponse): void {
    this.submitting.set(false);
    const fallback =
      err.status === 401 || err.status === 403
        ? 'E-mail ou senha incorretos.'
        : LOGIN_FAILED;
    const { formMessage } = this.apiErrors.handleForm(err, this.loginForm, fallback);
    this.error.set(formMessage);
  }

  protected navigate(): void {
    this.router.navigate(['/signup']);
  }

  protected clearForm(): void {
    this.loginForm.reset();
  }
}
