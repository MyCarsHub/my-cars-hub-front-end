import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { FormControl, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, timeout } from 'rxjs';
import { PageLoader } from '../../components/page-loader/page-loader';
import { AdditionalCompanyInvite } from './additional-company/additional-company-invite';
import { InviteClosedState, closedKindOf } from './invite-closed-state/invite-closed-state';
import { InviteLook } from './invite-look/invite-look';
import { InviteSituation } from './invite-look/invite-situation';
import { InviteWelcome } from './invite-welcome/invite-welcome';
import { OwnerInviteForm } from './owner-invite/owner-invite-form';
import { AuthService } from '../../services/auth.service';
import { InviteFlowService } from '../../services/invite-flow.service';
import {
  INVITE_UNREACHABLE_COPY,
  InviteStateView,
  attemptsLeftCopy,
  googleRequired,
  inviteAcceptProblemCopy,
  inviteAttemptsLeft,
  inviteFlowErrorCode,
  inviteStateView,
} from '../../services/invite-flow-errors';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { OwnerInviteCpfStore } from '../../services/owner-invite-cpf.store';
import { AddCompanyService } from '../../services/add-company.service';
import { ApiErrorService } from '../../services/api-error.service';
import { CHECKOUT_PLAN_CODE_KEY } from '../../services/billing.service';
import { LoginService } from '../../services/loginService';
import { SessionService } from '../../services/session.service';
import { homeRouteForRole } from '../../utils/home-route';
import {
  InviteAcceptAsMemberResponse,
  InviteValidateResponse,
} from '../../types/invite-flow.types';
import { InviteAdditionalCompany } from '../../types/add-company.types';
import { cpfShapeValidator, normalizeCpf } from '../../utils/document-mask';
import { cpfValidator } from '../../utils/validators/cpf.validator';
import { PENDING_INVITE_TOKEN_KEY } from '../invites/invite-session';
import {
  inviteTokenFromUrl,
  resumedFromGoogle,
  stripInviteTokenFromUrl,
} from './invite-landing-url';

/**
 * How long the backend locks an invite after too many wrong CPFs. Mirrors the backend; no
 * endpoint exposes it, so the copy reads it from here instead of retyping the number.
 */
export const INVITE_LOCK_MINUTES = 30;

/**
 * Hard ceiling of the "joining" screen: from the click (or the return from Google) to being
 * inside the company. Past it the screen stops spinning and offers a way out; an endless
 * spinner is the one outcome this page must never produce.
 */
export const INVITE_JOIN_TIMEOUT_MS = 20_000;

/** Ceiling of the "checking the invite" call. */
export const INVITE_VALIDATE_TIMEOUT_MS = 15_000;

const SLOW_COPY = 'A resposta demorou mais do que o esperado. Confira sua conexão e tente de novo.';

const CHECKOUT_FALLBACK = 'Não foi possível iniciar o pagamento. Tente novamente.';
const DECLINE_FALLBACK = 'Não foi possível recusar o convite. Tente novamente.';

const ONBOARDING_PATH = '/convite/cadastro';
const OWNER_CODE_PATH = '/convite/codigo';
const APP_PATH = '/dashboard';

type LandingView =
  | 'loading'
  | 'form'
  | 'existing'
  | 'owner'
  | 'owner-payment'
  | 'declined'
  | 'joining'
  | 'linked'
  | 'expired'
  | 'revoked'
  | 'used'
  | 'not-found'
  | 'no-token'
  | 'unreachable'
  | 'problem';

const sameEmail = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Public page of the invitation e-mail link: `/convite` (the old `/invite/accept` redirects
 * here). Lives OUTSIDE the authenticated shell - it is reachable logged out by design.
 *
 * Flow:
 *  1. The token is read from `?token=` (or a `#token=` fragment), stashed in sessionStorage
 *     and REMOVED from the address bar at once, so it never sits in history or a screenshot.
 *  2. `POST /invites/validate` decides the screen (PENDING new / PENDING existing / terminal).
 *  3. New account: the invitee types the CPF and `POST /invites/accept` returns an
 *     ONBOARDING token, parked in its own slot (never the normal auth slot); the manager or
 *     driver onboarding at `/convite/cadastro` confirms the data and lets them in.
 *  4. Existing account: "Aceitar convite" is the first action. A tab already signed in as the
 *     invitee goes straight to `accept-as-member`; otherwise Google login comes AFTER the
 *     click, `OauthSuccess` returns here with the resume flag and the page finishes on its own.
 *     A new VEHICLE OWNER may take this way too: only the server knows if there is a CPF on file.
 *  5. Owner invite of a company added through "Adicionar locadora" (`validate.additional`):
 *     Google only, whatever `accountKind` says (the CPF accept answers 409 for it). "A locadora é
 *     sua" shows the masked data with "Recusar convite" (`POST /invites/decline`, only
 *     possible BEFORE the accept); `accept-as-member` answers `ADDITIONAL_COMPANY`, and when the
 *     owner pays, the page ends on "Falta só pagar" (card checkout).
 */
@Component({
  selector: 'app-invite-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgOptimizedImage,
    RouterLink,
    PageLoader,
    AdditionalCompanyInvite,
    InviteClosedState,
    InviteLook,
    InviteSituation,
    InviteWelcome,
    OwnerInviteForm,
  ],
  templateUrl: './invite-landing.html',
  // "Back" from Google restores the page as it was left: the button must not stay busy.
  host: { '(window:pageshow)': 'redirecting.set(false)' },
})
export class InviteLanding implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly flow = inject(InviteFlowService);
  private readonly session = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly loginService = inject(LoginService);
  private readonly onboardingToken = inject(InviteOnboardingTokenStore);
  private readonly ownerCpf = inject(OwnerInviteCpfStore);
  private readonly addCompany = inject(AddCompanyService);
  private readonly apiErrors = inject(ApiErrorService);

  private token = '';
  private joinWatchdog: ReturnType<typeof setTimeout> | null = null;
  private pending: Subscription | null = null;
  /** The membership exists and its credential is parked: a stall from here on is "linked". */
  private memberReady = false;

  /**
   * Captured at construction: the component is created while the navigation that carries the
   * flag is still in flight, and `ngOnInit` runs after it has completed.
   */
  private readonly resumed = resumedFromGoogle(this.router, this.document);

  protected readonly view = signal<LandingView>('loading');
  protected readonly details = signal<InviteValidateResponse | null>(null);
  protected readonly submitting = signal(false);
  protected readonly redirecting = signal(false);
  protected readonly locked = signal(false);
  protected readonly attemptsLeft = signal<number | null>(null);
  protected readonly problemMessage = signal('');
  /** Set when the member join failed in a way a different Google account fixes. */
  protected readonly canSwitchAccount = signal(false);
  /** No usable session: the person only has to sign in, no account to change. */
  protected readonly needsGoogle = signal(false);
  /** The failure may go away on its own (slow or broken network, 5xx): offer "Tentar de novo". */
  protected readonly retryable = signal(false);
  /** Where "Continuar" of the `linked` screen goes (a full page load). */
  protected readonly linkedTarget = signal(APP_PATH);

  protected readonly lockMinutes = INVITE_LOCK_MINUTES;
  protected readonly companyName = computed(() => this.details()?.companyName ?? '');
  protected readonly roleLabel = computed(() => this.details()?.roleLabel ?? '');
  protected readonly inviterName = computed(() => this.details()?.inviterName?.trim() ?? '');
  protected readonly inviteeEmail = computed(() => this.details()?.email?.trim() ?? '');
  /** Closed screens (expired, revoked…): one child component, picked by the view. */
  protected readonly closedKind = computed(() => closedKindOf(this.view()));
  protected readonly roleCode = computed(() => this.details()?.roleCode ?? '');
  /** Vehicle owner invite: its own screen. No `roleCode` (older backend) = not an owner. */
  protected readonly vehicleOwner = computed(() => this.roleCode() === 'VEHICLE_OWNER');
  private readonly knownAccount = computed(() => this.details()?.accountKind === 'EXISTING');
  /** Way out of a wrong Google account. Not for an existing account: the server refuses its CPF. */
  protected readonly canUseCpf = computed(() => this.vehicleOwner() && !this.knownAccount());

  /** Owner invite: the landing's `additional`, then the accept's (with the full address). */
  protected readonly additional = signal<InviteAdditionalCompany | null>(null);
  protected readonly busy = signal(false);
  protected readonly actionError = signal<string | null>(null);
  /** This tab already holds the invitee's own session: the button accepts, no Google step. */
  protected readonly signedInAsInvitee = signal(false);
  protected readonly ownerPays = computed(() => this.additional()?.payer === 'OWNER');

  protected readonly cpf = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, cpfShapeValidator(), cpfValidator()],
  });

  protected readonly cpfMessages = computed<Readonly<Record<string, string>>>(() => {
    const left = this.attemptsLeft();
    return {
      required: 'Informe seu CPF.',
      cpfShape: 'Faltou algum número do CPF. Confira os 11 dígitos do seu documento.',
      cpfInvalid: 'Esse CPF não confere. Confira os números no seu documento.',
      cpfMismatch:
        'Este CPF não confere com o convite.' + (left !== null ? ` ${attemptsLeftCopy(left)}` : ''),
    };
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearJoinWatchdog();
      this.pending?.unsubscribe();
    });
  }

  ngOnInit(): void {
    const fromUrl = inviteTokenFromUrl(this.route.snapshot);

    if (fromUrl) {
      // Re-stash on every entry: `SessionService.clear()` wipes it and the URL is the only
      // place the token survives for sure.
      this.session.setItem(PENDING_INVITE_TOKEN_KEY, fromUrl);
      stripInviteTokenFromUrl(this.router, this.route);
    }

    const token = fromUrl ?? (this.session.getItem(PENDING_INVITE_TOKEN_KEY) ?? '').trim();
    if (!token) {
      this.view.set('no-token');
      return;
    }
    this.token = token;
    this.validate();
  }

  /**
   * Starts over from the validate call. The resume flag is kept on purpose: a retry after a
   * failed join must finish the join, not send the person through Google a second time.
   */
  protected retry(): void {
    this.validate();
  }

  /** New account: CPF gate, then the onboarding (manager or driver) confirms the data. */
  protected submit(): void {
    if (this.submitting() || this.locked()) return;
    if (this.cpf.invalid) {
      this.cpf.markAsTouched();
      return;
    }

    this.submitting.set(true);
    this.pending = this.flow.accept(this.token, normalizeCpf(this.cpf.value)).subscribe({
      next: (response) => {
        this.submitting.set(false);
        // Its own slot, never the normal auth token: this credential only opens onboarding.
        this.onboardingToken.set(response.onboardingToken);
        this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
        this.memberReady = true;
        this.goTo(ONBOARDING_PATH);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.handleAcceptError(err);
      },
    });
  }

  /**
   * Existing account, the "Aceitar convite" button. A tab that already holds a session of the
   * invitee's own account accepts right away; any other tab goes to Google first (the token is
   * stashed, and `OauthSuccess` brings the person back to finish).
   */
  protected acceptExisting(): void {
    if (this.redirecting() || this.view() === 'joining') return;
    if (this.sessionIsTheInvitee()) {
      this.joinAsMember();
      return;
    }
    this.continueWithGoogle();
  }

  /** Stashes the token and hands the tab to Google. */
  protected continueWithGoogle(): void {
    if (this.redirecting()) return;
    this.redirecting.set(true);
    this.session.setItem(PENDING_INVITE_TOKEN_KEY, this.token);
    this.loginService.loginWithGoogle();
  }

  /** Drops the wrong Google session and starts the Google flow again for this invite. */
  protected switchAccount(): void {
    if (this.redirecting()) return;
    this.auth.logout();
    this.continueWithGoogle();
  }

  /** `linked` screen: the invite WAS accepted, so the only way on is loading the app afresh. */
  protected continueIntoApp(): void {
    this.document.defaultView?.location.assign(this.linkedTarget());
  }

  /** "Recusar convite" (owner invite, before the accept): cancels it and tells the creator. */
  protected declineInvite(): void {
    if (this.busy() || this.redirecting()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.pending = this.flow.decline(this.token).subscribe({
      next: () => {
        this.busy.set(false);
        this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
        this.view.set('declined');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        if (this.changeScreenFor(err)) return;
        this.actionError.set(this.apiErrors.messageFor(err, DECLINE_FALLBACK));
      },
    });
  }

  /** "Pagar com cartão": the card checkout of the company the session now belongs to. */
  protected payWithCard(): void {
    const companyId = this.session.getCompanyIdFromToken();
    if (this.busy() || !companyId) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.pending = this.addCompany.checkout(companyId).subscribe({
      next: (url) => {
        if (!url) {
          this.busy.set(false);
          this.actionError.set(CHECKOUT_FALLBACK);
          return;
        }
        const planCode = this.additional()?.planCode;
        if (planCode) this.session.setItem(CHECKOUT_PLAN_CODE_KEY, planCode);
        this.addCompany.goToCheckout(url);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, CHECKOUT_FALLBACK));
      },
    });
  }

  /** "Agora não" on "Pagamento": into the app, whose waiting sheet offers the payment again. */
  protected payLater(): void {
    if (this.busy()) return;
    this.goTo(APP_PATH);
  }

  private validate(): void {
    this.pending?.unsubscribe();
    this.view.set('loading');
    this.pending = this.flow
      .validate(this.token)
      .pipe(timeout(INVITE_VALIDATE_TIMEOUT_MS))
      .subscribe({
        next: (details) => {
          this.details.set(details);
          this.decide(details);
        },
        error: (err: unknown) => {
          if (inviteFlowErrorCode(err) === 'INVITE_NOT_FOUND') {
            this.close('not-found');
            return;
          }
          this.view.set('unreachable');
        },
      });
  }

  private decide(details: InviteValidateResponse): void {
    switch (details.state) {
      case 'EXPIRED':
        this.close('expired');
        return;
      case 'REVOKED':
        this.close('revoked');
        return;
      case 'USED':
        this.close('used');
        return;
      case 'PENDING':
        break;
    }

    const owner = details.additional ?? null;
    this.additional.set(owner);
    const byGoogle = owner !== null || this.vehicleOwner() || this.knownAccount();
    // Back from Google with a session in this tab: finish without a second click.
    if (byGoogle && this.resumed && this.session.getToken()) {
      this.joinAsMember();
      return;
    }
    if (owner) {
      // Added company: never the CPF form (`/accept` answers 409 for it).
      this.signedInAsInvitee.set(this.sessionIsTheInvitee());
      this.view.set('owner');
      return;
    }
    this.view.set(this.knownAccount() ? 'existing' : 'form');
  }

  /** `true` only when the tab's session is the account the invite was sent to. */
  private sessionIsTheInvitee(): boolean {
    if (!this.session.getToken()) return false;
    // A token the local clock calls expired goes the Google way: joining with it could earn a 401
    // that drops the invite. Advisory only — Google works either way, so a wrong clock costs one
    // round-trip, never a loop (the 2026-12-08 incident).
    if (this.session.isTokenPastExpiryByLocalClock()) return false;
    return sameEmail(this.session.getEmailFromToken(), this.details()?.email);
  }

  private joinAsMember(): void {
    this.pending?.unsubscribe();
    // A request in the background may have ended the session: never send without one.
    if (!this.session.getToken()) {
      this.joinRefused(googleRequired());
      return;
    }
    this.view.set('joining');
    this.armJoinWatchdog();
    this.pending = this.flow.acceptAsMember(this.token).subscribe({
      next: (response) => this.joined(response),
      error: (err: unknown) => {
        this.clearJoinWatchdog();
        this.joinRefused(err);
      },
    });
  }

  private joinRefused(err: unknown): void {
    const code = inviteFlowErrorCode(err);
    this.needsGoogle.set(code === 'INVITE_GOOGLE_ACCOUNT_REQUIRED');
    this.canSwitchAccount.set(
      this.needsGoogle() ||
        code === 'INVITE_EMAIL_MISMATCH' ||
        code === 'INVITE_EMAIL_NOT_VERIFIED',
    );
    if (this.changeScreenFor(err)) return;
    this.showProblem(inviteAcceptProblemCopy(err, this.companyName()), code === null);
  }

  /** The membership exists. Whatever happens from here must not look like "not joined". */
  private joined(response: InviteAcceptAsMemberResponse): void {
    try {
      // A DRIVER whose registration is still pending gets an ONBOARDING token and NO access
      // token: CNH and address come first, then the onboarding hands out the session.
      if (response.next === 'DRIVER_ONBOARDING' && response.onboardingToken) {
        this.onboardingToken.set(response.onboardingToken);
        this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
        this.memberReady = true;
        this.goTo(ONBOARDING_PATH);
        return;
      }

      if (!response.accessToken) {
        // No token in either contract shape: never store the string "undefined" as the session.
        this.clearJoinWatchdog();
        this.showProblem(inviteAcceptProblemCopy(null, this.companyName()), true);
        return;
      }

      this.flow.signIn(response.accessToken, { name: response.companyName, role: response.role });
      this.memberReady = true;

      if (response.next === 'ADDITIONAL_COMPANY') {
        this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
        if (response.additional) this.additional.set(response.additional);
        if (this.ownerPays()) {
          // The company opens on the 1st payment, and the owner is the one who pays.
          this.clearJoinWatchdog();
          this.view.set('owner-payment');
          return;
        }
        this.goTo(APP_PATH);
        return;
      }
      // The granted role decides where the app opens (driver panel, owner area, dashboard).
      this.goTo(homeRouteForRole(response.role));
    } catch {
      // An exception inside an rx `next` is reported out of band and would leave the spinner.
      this.clearJoinWatchdog();
      this.showProblem(inviteAcceptProblemCopy(null, this.companyName()), true);
    }
  }

  /**
   * Navigates inside the SPA and guarantees an exit: a refused navigation (`false`), a
   * rejected one (redirect storm, a guard that throws) and one that never settles all end on
   * the `linked` screen, never on the spinner. The account is already in; saying "failed"
   * here would be false.
   */
  private goTo(path: string): void {
    this.linkedTarget.set(path);
    // The loader stays up for the whole hand-over: no form left to press twice.
    this.view.set('joining');
    this.armJoinWatchdog();
    this.router.navigate([path], { replaceUrl: true }).then(
      (ok) => {
        if (!ok) this.showLinked();
      },
      () => this.showLinked(),
    );
  }

  private showLinked(): void {
    this.clearJoinWatchdog();
    this.view.set('linked');
  }

  /** One ceiling per phase of "click to inside": the call, then the sign-in and navigation. */
  private armJoinWatchdog(): void {
    this.clearJoinWatchdog();
    this.joinWatchdog = setTimeout(() => {
      this.joinWatchdog = null;
      if (this.view() !== 'joining') return;
      this.pending?.unsubscribe();
      if (this.memberReady) {
        this.showLinked();
        return;
      }
      this.showProblem(SLOW_COPY, true);
    }, INVITE_JOIN_TIMEOUT_MS);
  }

  private clearJoinWatchdog(): void {
    if (this.joinWatchdog !== null) clearTimeout(this.joinWatchdog);
    this.joinWatchdog = null;
  }

  private handleAcceptError(err: unknown): void {
    switch (inviteFlowErrorCode(err)) {
      case 'INVITE_CPF_MISMATCH': {
        const left = inviteAttemptsLeft(err);
        if (left === 0) {
          this.locked.set(true);
          return;
        }
        this.attemptsLeft.set(left);
        this.cpf.setErrors({ cpfMismatch: true });
        this.cpf.markAsTouched();
        return;
      }
      case 'INVITE_CPF_INVALID':
        this.cpf.setErrors({ cpfInvalid: true });
        this.cpf.markAsTouched();
        return;
      case 'INVITE_REQUIRES_SIGN_IN':
        this.view.set('existing');
        return;
      case 'INVITE_EMAIL_CODE_REQUIRED': // Owner invite: code + CPF page; CPF goes in memory only.
        this.ownerCpf.set(normalizeCpf(this.cpf.value));
        void this.router.navigate([OWNER_CODE_PATH]);
        return;
      default:
        if (this.changeScreenFor(err)) return;
        this.showProblem(
          inviteAcceptProblemCopy(err, this.companyName()),
          inviteFlowErrorCode(err) === null,
        );
    }
  }

  /** The invite is over: forgotten too, or the next Google sign-in in this tab would come back here. */
  private close(state: InviteStateView): void {
    this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
    this.view.set(state);
  }

  /** Errors that mean "this invite is in another state": the matching screen replaces the form. */
  private changeScreenFor(err: unknown): boolean {
    if (inviteFlowErrorCode(err) === 'INVITE_LOCKED') {
      this.locked.set(true);
      if (this.view() !== 'form') this.view.set('form');
      return true;
    }
    const state = inviteStateView(err);
    if (state) this.close(state);
    return state !== null;
  }

  private showProblem(message: string, retryable: boolean): void {
    // A dead connection is retryable from its own screen; a refusal that names a cause is
    // terminal, and an unnamed failure (5xx, timeout) offers the retry on the problem screen.
    this.problemMessage.set(message);
    this.retryable.set(retryable);
    this.view.set(message === INVITE_UNREACHABLE_COPY ? 'unreachable' : 'problem');
  }
}
