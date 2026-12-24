import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { animate, style, transition, trigger } from '@angular/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { OnboardingService } from './onboarding.service';
import { ACCOUNT_STEP, DriverOnboardingPayload, OnboardingData } from './onboarding.types';
import { OnboardingPathBar } from '../../components/onboarding-path/onboarding-path-bar';
import {
  DRIVER_ONBOARDING_STEPS,
  DRIVER_ONBOARDING_TOTAL,
  driverOnboardingStepLabel,
  driverOnboardingStepText,
  ONBOARDING_STEPS,
  ONBOARDING_TOTAL,
  onboardingStepLabel,
  onboardingStepText,
} from '../../components/onboarding-path/onboarding-path';
import { StepAccount } from './components/step-account';
import { StepWelcome, WelcomeDestination } from './components/step-welcome';
import { AccountKindChoice, StepChoose } from './components/step-choose';
import { StepDriverAccount } from './components/step-driver-account';
import { StepDriverDone } from './components/step-driver-done';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { homeRouteForRole } from '../../utils/home-route';
import { OnboardingTrialLine } from './components/trial-line';
import { WelcomeReady } from './components/welcome-ready';
import { PaintedCard } from '../../components/core/painted-card/painted-card';
import { UiNext } from '../../services/ui-next.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { AuthService } from '../../services/auth.service';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { SessionService } from '../../services/session.service';
import { BillingAccessService } from '../../services/billing-access.service';
import { clearServerErrors } from '../../services/api-error';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { LoggerService } from '../../services/logger.service';
import { PlanIntent, PlanIntentService } from '../../services/plan-intent.service';
import { PLAN_CAPACITY } from '../../utils/plan-limits';
import { PLAN_PRICES } from '../landing/landing-plans';
import { formatDayMonth, parseServerTime } from '../../utils/server-time';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Reads `retryAfterSeconds` from the 429 body. The endpoint is capped at 5 requests /
 * 60s per IP; we never retry automatically, we tell the user how long to wait.
 */
function retryAfterSecondsOf(err: HttpErrorResponse): number | null {
  const body: unknown = err.error;
  if (typeof body === 'object' && body !== null && 'retryAfterSeconds' in body) {
    const seconds = (body as { retryAfterSeconds?: unknown }).retryAfterSeconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
      return Math.ceil(seconds);
    }
  }
  const header = err.headers?.get('Retry-After');
  const parsed = header === null || header === undefined ? NaN : Number(header);
  return Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : null;
}

/** Nome do plano como a landing o mostra — a mesma palavra que a pessoa clicou. */
const PLAN_LABEL: Readonly<Record<PlanIntent, string>> = {
  STARTER: 'Starter',
  PRO: 'Pro',
  SCALE: 'Scale',
};

/**
 * `account` = Passo 1 de 4 (the form); `welcome` = the account exists, Passo 2 de 4 next.
 * Motorista independente (liberação `INDEPENDENT_DRIVER`): `choose` = "Dono de locadora ou
 * Motorista", antes de qualquer passo; `driver` = "Seus dados" (Passo 1 de 2); `driverDone` = a
 * conta de motorista existe (Passo 2 de 2).
 */
type OnboardingPhase = 'choose' | 'account' | 'welcome' | 'driver' | 'driverDone';

/**
 * Onboarding as ONE screen (canvas "Onboarding: passos unificados (07/12)"): personal data
 * and the company together ("Criar sua conta", Passo 1 de 4), then the welcome screen that
 * already points at Passo 2 de 4.
 *
 * Same backend contract as the old 4-screen wizard, nothing new: the CNPJ availability
 * pre-flight, then ONE `POST /onboarding/step` with everything the three data steps used to
 * send, then `POST /onboarding/finish`. "Criar conta" runs the three in sequence, so the
 * account exists when the welcome screen opens — which is why it has no "Voltar".
 */
@Component({
  selector: 'app-onboarding-container',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OnboardingPathBar,
    StepAccount,
    StepWelcome,
    StepChoose,
    StepDriverAccount,
    StepDriverDone,
    OnboardingTrialLine,
    AlertBanner,
    WelcomeReady,
    PaintedCard,
  ],
  templateUrl: './onboarding-container.html',
  styleUrl: './onboarding-container.css',
  animations: [
    trigger('backdropFade', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('250ms ease-out', style({ opacity: 1 })),
      ]),
      transition(':leave', [animate('200ms ease-in', style({ opacity: 0 }))]),
    ]),
    trigger('cardEnter', [
      transition(':enter', [
        style({ opacity: 0, transform: 'scale(0.95) translateY(12px)' }),
        animate(
          '300ms 80ms cubic-bezier(0.4, 0, 0.2, 1)',
          style({ opacity: 1, transform: 'scale(1) translateY(0)' }),
        ),
      ]),
    ]),
  ],
})
export class OnboardingContainer implements OnInit {
  protected readonly svc = inject(OnboardingService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly layoutStore = inject(LayoutStore);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly session = inject(SessionService);
  private readonly activation = inject(FleetActivationService);
  private readonly billingAccess = inject(BillingAccessService);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** True once the initial GET /onboarding call has resolved */
  protected readonly loaded = signal(false);

  private readonly flags = inject(FeatureFlagsService);
  /** Visual novo: tela cheia, e o caminho da locadora conta 2 passos (conta e 1º carro). */
  protected readonly next = inject(UiNext).on;
  private readonly twoSteps = computed(() => this.next() && !this.driverPath());

  /** Com a liberação, o primeiro acesso começa pela escolha; sem ela, direto no formulário. */
  protected readonly phase = signal<OnboardingPhase>(
    this.flags.independentDriver() ? 'choose' : 'account',
  );

  /** O caminho do motorista tem 2 passos; o da locadora, 4. */
  protected readonly driverPath = computed(
    () => this.phase() === 'driver' || this.phase() === 'driverDone',
  );

  /** Position in the path: the form is step 1, the next screen announces step 2. */
  protected readonly journeyStep = computed(() =>
    this.phase() === 'account' || this.phase() === 'driver' ? 1 : 2,
  );
  protected readonly journeyTotal = computed(() =>
    this.driverPath() ? DRIVER_ONBOARDING_TOTAL : this.next() ? 2 : ONBOARDING_TOTAL,
  );
  /** "Criar sua conta" / "Seus dados": o nome do passo, da fonte única do caminho. */
  protected readonly journeyTitle = computed(() =>
    this.driverPath()
      ? DRIVER_ONBOARDING_STEPS[this.journeyStep() - 1]
      : (ONBOARDING_STEPS[this.journeyStep() - 1] ?? ONBOARDING_STEPS[0]),
  );
  /** "Passo 1 de 4" / "Passo 1 de 2". */
  protected readonly journeyLabel = computed(() =>
    this.driverPath()
      ? driverOnboardingStepLabel(this.journeyStep())
      : this.twoSteps()
        ? `Passo ${this.journeyStep()} de 2`
        : onboardingStepLabel(this.journeyStep()),
  );
  protected readonly journeyText = computed(() =>
    this.driverPath()
      ? driverOnboardingStepText(this.journeyStep())
      : this.twoSteps()
        ? `Passo ${this.journeyStep()} de 2: ${ONBOARDING_STEPS[this.journeyStep() - 1]}`
        : onboardingStepText(this.journeyStep()),
  );

  /**
   * O plano que a pessoa escolheu na landing, consumido UMA vez na entrada.
   *
   * Não vai para o backend: o plano de entrada é decidido no servidor e o
   * `CompanyService` ignora `planId` do corpo de propósito. Isto existe para o
   * produto não fingir que a pessoa não escolheu nada (FIX-0291).
   *
   * Lido no campo em vez de num `ngOnInit` porque `consume()` apaga: rodar duas
   * vezes devolveria `null` na segunda e a mensagem sumiria no meio do fluxo.
   */
  protected readonly chosenPlan = signal<PlanIntent | null>(inject(PlanIntentService).consume());

  /** Rótulo humano do plano escolhido, ou `null` quando não houve escolha paga. */
  protected readonly chosenPlanLabel = computed(() => {
    const plan = this.chosenPlan();
    return plan === null ? null : PLAN_LABEL[plan];
  });

  /**
   * Name of the Google account, from `GET /onboarding` (`googleName`). The back-end answers
   * `null` for an account without a Google identity, so a local account never sees its name
   * presented as Google's: the field starts empty and there is no hint.
   */
  protected readonly googleName = computed(() => this.svc.state().googleName ?? '');

  /** Accumulated form data — what the account form emitted last. */
  private readonly pendingData = signal<OnboardingData>({});

  /** Whether the account form is valid. Starts false until the form reports. */
  protected readonly stepValid = signal(false);

  private readonly stepAccountRef = viewChild(StepAccount);
  private readonly stepDriverRef = viewChild(StepDriverAccount);

  /** "Voltar" aparece nos formulários quando a pessoa chegou a eles pela escolha. */
  protected readonly canGoBackToChoose = computed(
    () => this.flags.independentDriver() && (this.phase() === 'account' || this.phase() === 'driver'),
  );

  /** O que o formulário do motorista emitiu por último. */
  private readonly driverData = signal<DriverOnboardingPayload | null>(null);

  /**
   * Anything that must lock "Criar conta": the CNPJ check, the step save or the finish.
   * Without it a slow response would leave the button clickable and the user could fire the
   * request again — straight into the 5/60s rate limit.
   */
  protected readonly busy = computed(() => this.svc.loading() || this.svc.checkingCnpj());

  /**
   * Single banner slot. Save / finish failures are claimed here (after their `fieldErrors`
   * were pushed onto the form); load failures come from the service.
   */
  private readonly actionError = signal<string | null>(null);
  protected readonly error = computed(() => this.actionError() ?? this.svc.loadError());

  /**
   * Merged view of backend data + unsaved local changes, given to the form as
   * [initialData] — only after `loaded` is true, so its ngOnInit reads the prefilled values.
   */
  protected readonly formData = computed<OnboardingData>(() => ({
    ...this.svc.formData(),
    ...this.pendingData(),
  }));

  /** Visual novo: o cartão que se preenche enquanto a pessoa digita. */
  protected readonly preview = computed(() => {
    const data = this.formData();
    const company = data.companyName?.trim() || 'Sua locadora';
    return { company, person: data.name?.trim() || this.googleName(), initial: company.charAt(0).toUpperCase() };
  });

  protected readonly nextLabel = computed(() => {
    if (this.svc.checkingCnpj()) return 'Verificando...';
    if (this.svc.loading()) return 'Salvando...';
    return 'Criar conta';
  });

  /**
   * Why "Criar conta" is blocked, announced next to the button (`aria-describedby` +
   * polite live region).
   */
  protected readonly nextBlockedReason = computed<string | null>(() => {
    if (this.phase() !== 'account' && this.phase() !== 'driver') return null;
    if (!this.loaded() || this.busy() || this.stepValid()) return null;
    return 'Preencha os campos obrigatórios para continuar.';
  });

  /**
   * The trial BEFORE it exists. The subscription is created by `/finish`, so this screen
   * can only say what `/finish` will create: the TRIAL row's days and vehicle cap, copied in
   * `PLAN_PRICES.trialDays` and `PLAN_CAPACITY.TRIAL` from the `plans` table.
   */
  private readonly openedAt = Date.now();
  private readonly estimatedTrial = {
    until: formatDayMonth(new Date(this.openedAt + PLAN_PRICES.trialDays * DAY_MS)),
    vehicles: PLAN_CAPACITY.TRIAL.vehicles,
  };

  /**
   * After `/finish`, the real subscription: `trialEndsAt` and the effective vehicle cap of
   * `GET /billing/access-status`. Falls back to the estimate while it loads or if it fails.
   */
  protected readonly trial = computed(() => {
    if (this.phase() !== 'welcome') return this.estimatedTrial;
    const status = this.billingAccess.status();
    const ends = parseServerTime(status?.trialEndsAt);
    const vehicles = status?.plan?.maxVehicles;
    return {
      until: ends ? formatDayMonth(ends) : this.estimatedTrial.until,
      vehicles: typeof vehicles === 'number' ? vehicles : this.estimatedTrial.vehicles,
    };
  });

  ngOnInit(): void {
    // Load backend state first; only render the form after this resolves so that its
    // ngOnInit gets the correct pre-filled data.
    this.svc.loadState().subscribe({
      next: (state) => {
        if (state.isCompleted) {
          this.router.navigate(['/dashboard']);
          return;
        }
        this.loaded.set(true);
      },
      error: (err: HttpErrorResponse) => {
        // Even on error, show the form (fields will be empty). The message is inline —
        // `OnboardingService.loadState` already claimed and formatted it.
        this.loaded.set(true);
        this.actionError.set(
          this.apiErrors.messageFor(
            err,
            'Não foi possível carregar seu progresso. Você pode continuar mesmo assim.',
          ),
        );
      },
    });
  }

  protected onStepFormChange(data: Partial<OnboardingData>): void {
    this.pendingData.update((prev) => ({ ...prev, ...data }));
  }

  protected onStepValidityChange(valid: boolean): void {
    this.stepValid.set(valid);
  }

  /** "Sou dono de locadora" segue o caminho de sempre; "Sou motorista", o de 2 passos. */
  protected onChooseKind(choice: AccountKindChoice): void {
    this.stepValid.set(false);
    this.actionError.set(null);
    this.phase.set(choice === 'driver' ? 'driver' : 'account');
    this.focusStepHeading();
  }

  /** Volta para a escolha, enquanto nada foi criado. */
  protected onBackToChoose(): void {
    if (this.busy()) return;
    this.stepValid.set(false);
    this.actionError.set(null);
    this.phase.set('choose');
    this.focusStepHeading();
  }

  protected onDriverFormChange(data: DriverOnboardingPayload): void {
    this.driverData.set(data);
  }

  /**
   * "Criar conta" do motorista: um `POST /onboarding/driver/finish` cria o espaço pessoal e
   * devolve o token DRIVER nele. A sessão é gravada da resposta, como no `finish()` da locadora.
   */
  protected onCreateDriverAccount(): void {
    if (this.busy()) return;
    const data = this.driverData();
    if (!this.stepValid() || !data) {
      this.stepDriverRef()?.markAllTouched();
      return;
    }
    this.actionError.set(null);
    const form = this.stepDriverRef()?.form;
    if (form) clearServerErrors(form);

    this.svc
      .finishDriver(data)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.authService.applyFinishResponse(response);
          this.layoutStore.refreshTenants();
          this.authService
            .hydrateSession()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: () => this.layoutStore.refreshTenants(),
              error: (err: HttpErrorResponse) =>
                this.logger.error('[onboarding] hydrateSession falhou após o cadastro do motorista', err, {
                  source: 'onboarding.driverFinish.hydrateSession',
                }),
            });
          this.phase.set('driverDone');
          this.focusStepHeading();
        },
        error: (err: HttpErrorResponse) => {
          const driverForm = this.stepDriverRef()?.form;
          const fallback = 'Não foi possível criar sua conta de motorista. Tente novamente.';
          if (!driverForm) {
            this.actionError.set(this.apiErrors.messageFor(err, fallback));
            return;
          }
          this.actionError.set(this.apiErrors.handleForm(err, driverForm, fallback).formMessage);
        },
      });
  }

  /** "Ir para o meu painel": a casa do papel DRIVER. */
  protected onDriverDone(): void {
    void this.router.navigateByUrl(homeRouteForRole('DRIVER'), { replaceUrl: true });
  }

  /** "Sair": the person can leave before creating anything. */
  protected onLogout(): void {
    this.authService.logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  /** "Criar conta": CNPJ check (when declared) → save → finish. */
  protected onCreateAccount(): void {
    if (this.busy()) return;

    if (!this.stepValid()) {
      this.stepAccountRef()?.markAllTouched();
      return;
    }

    this.actionError.set(null);
    const form = this.stepAccountRef()?.form;
    if (form) clearServerErrors(form);

    const fullData: OnboardingData = {
      ...this.svc.formData(),
      ...this.pendingData(),
    };

    if (fullData.hasCnpj && isValidCnpj(fullData.cnpj ?? '')) {
      this.saveAfterAvailabilityCheck(fullData);
      return;
    }

    this.saveAndFinish(fullData);
  }

  /**
   * Advisory pre-flight for the CNPJ. `stepValid()` already guarantees the local mod-11
   * passed, and the `isValidCnpj` guard above repeats it, so a value the client can already
   * reject never costs a request against the 5/60s bucket.
   *
   * A 409 / 400 blocks and lands inline on the field. A 429 blocks with the wait time.
   * Anything else — offline, timeout, 5xx — lets the user through: the check is a
   * courtesy and `/finish` plus the database trigger remain the real gate.
   */
  private saveAfterAvailabilityCheck(fullData: OnboardingData): void {
    this.svc
      .checkCnpjAvailability(fullData.cnpj ?? '')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.saveAndFinish(fullData),
        error: (err: HttpErrorResponse) => {
          if (err.status === 409 || err.status === 400) {
            // Copy comes from the backend: the 409 is deliberately generic and must not
            // be reworded into anything that confirms a registration exists.
            this.claimFormError(err, 'Não foi possível usar este CNPJ.');
            return;
          }
          if (err.status === 429) {
            this.blockForRateLimit(err);
            return;
          }
          // Advisory only — never trap the user behind a check that failed on our side.
          this.apiErrors.claim(err);
          this.saveAndFinish(fullData);
        },
      });
  }

  /** 429: tell the user how long to wait. We never retry on their behalf. */
  private blockForRateLimit(err: HttpErrorResponse): void {
    this.apiErrors.claim(err);
    const seconds = retryAfterSecondsOf(err);
    this.actionError.set(
      seconds === null
        ? 'Muitas verificações seguidas. Aguarde um minuto e tente novamente.'
        : `Muitas verificações seguidas. Aguarde ${seconds} segundos e tente novamente.`,
    );
  }

  private saveAndFinish(fullData: OnboardingData): void {
    this.svc
      .saveStep(ACCOUNT_STEP, fullData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.doFinish(),
        error: (err: HttpErrorResponse) =>
          this.claimFormError(err, 'Não foi possível salvar seus dados. Tente novamente.'),
      });
  }

  private doFinish(): void {
    this.svc
      .finish()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          // Happy path: /onboarding/finish já retorna JWT scoped + companyId + companyName +
          // role. Persistimos sessionStorage IMEDIATAMENTE a partir desse payload — sem
          // depender do /auth/me (latência de read-your-writes do Supabase session pooler).
          // hydrateSession() roda em fire-and-forget só pra enriquecer perfil.
          if (response?.token) {
            this.authService.applyFinishResponse(response);
            this.layoutStore.refreshTenants();

            this.authService
              .hydrateSession()
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: () => this.layoutStore.refreshTenants(),
                error: (err: HttpErrorResponse) => {
                  // Não bloqueia: dados essenciais já persistidos via applyFinishResponse.
                  this.logger.error('[onboarding] hydrateSession falhou após finish', err, {
                    source: 'onboarding.finish.hydrateSession',
                  });
                },
              });

            this.showWelcome();
            return;
          }
          // Fallback (409 "já finalizado" ou response sem token): tenta getMe com retry
          // porque não temos o token direto.
          this.fetchMeAndProceed(0);
        },
        error: (err: HttpErrorResponse) =>
          this.claimFormError(
            err,
            'Não foi possível finalizar seu cadastro. Verifique os dados e tente novamente.',
          ),
      });
  }

  /**
   * The account exists: switch to the welcome screen and ask for the real trial. The
   * access status was cached as "no subscription" while the onboarding token was in use,
   * so it is invalidated first.
   */
  private showWelcome(): void {
    this.phase.set('welcome');
    this.focusStepHeading();
    this.billingAccess.invalidate();
    this.billingAccess
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  /**
   * Welcome actions. "Cadastrar o 1º carro" opens the vehicle form with the activation
   * query (same as the `firstVehicleGuard` redirect); "Pular por enquanto" records the skip
   * BEFORE navigating — without it the `firstVehicleGuard` would send the user straight
   * back to /veiculos/novo, turning the skip into a loop (FEAT-0080).
   */
  protected onWelcomeChoice(destination: WelcomeDestination): void {
    if (destination === 'vehicle') {
      this.router.navigate(['/veiculos', 'novo'], { queryParams: { ativacao: '1' } });
      return;
    }
    this.activation.skip();
    this.router.navigate(['/dashboard']);
  }

  /**
   * Backend `fieldErrors` land on the matching control of the form (inline, under the
   * field); only what is left over reaches the banner. Never a toast. On this single screen
   * that now includes the `/finish` validations (CPF, CNPJ), which used to have no field to
   * land on because they ran from the welcome step.
   */
  private claimFormError(err: HttpErrorResponse, fallback: string): void {
    const form = this.stepAccountRef()?.form;
    if (!form) {
      this.actionError.set(this.apiErrors.messageFor(err, fallback));
      return;
    }
    const { formMessage } = this.apiErrors.handleForm(err, form, fallback);
    this.actionError.set(formMessage);
  }

  /**
   * Chama /auth/me após finish() sem token. Se o getMe voltar SEM companies (race com o
   * commit da tx do finish — visibility no pooler / read replica), retenta com backoff.
   */
  private static readonly MAX_LINK_ATTEMPTS = 6;
  private static readonly LINK_RETRY_DELAY_MS = 1500;

  private fetchMeAndProceed(attempt: number): void {
    this.authService.getMe().subscribe({
      next: () => {
        const selectedId = this.session.getItem('selectedCompanyId');
        if (selectedId) {
          this.layoutStore.refreshTenants();
          this.showWelcome();
          return;
        }
        if (attempt + 1 < OnboardingContainer.MAX_LINK_ATTEMPTS) {
          const delay = OnboardingContainer.LINK_RETRY_DELAY_MS;
          setTimeout(() => this.fetchMeAndProceed(attempt + 1), delay);
          return;
        }
        this.logger.warn('[onboarding] exhausted retries', {
          selectedCompanyId: this.session.getItem('selectedCompanyId'),
          userCompanies: this.session.getItem('userCompanies'),
          onboardingCompleted: this.session.getItem('onboardingCompleted'),
        });
        this.actionError.set(
          'Não conseguimos vincular sua empresa. Tente novamente ou faça logout e login.',
        );
      },
      error: (err: HttpErrorResponse) => {
        this.logger.error('[onboarding] getMe error', err, {
          source: 'onboarding.finish.fetchMeAndProceed',
        });
        this.claimFormError(
          err,
          'Não foi possível finalizar seu cadastro. Verifique os dados e tente novamente.',
        );
      },
    });
  }

  /**
   * Swapping the form for the welcome screen drops `document.activeElement` to BODY. After
   * the next render, focus the new heading (`tabindex="-1"`) so the change is announced.
   */
  private focusStepHeading(): void {
    afterNextRender(
      () => {
        this.host.nativeElement.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus();
      },
      { injector: this.injector },
    );
  }
}
