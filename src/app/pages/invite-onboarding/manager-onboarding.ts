import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { PageLoader } from '../../components/page-loader/page-loader';
import { InviteConsent } from '../invite-landing/invite-look/invite-consent';
import { InviteLook } from '../invite-landing/invite-look/invite-look';
import { InvitePoint, InvitePoints } from '../invite-landing/invite-look/invite-points';
import { InviteSituation } from '../invite-landing/invite-look/invite-situation';
import { DriverOnboarding } from './driver-onboarding';
import { DonePlace, InviteDone } from './invite-done';
import { InviteRegistration } from './invite-registration';
import { OwnerTermsStep } from './owner-terms-step';
import { InviteFlowService } from '../../services/invite-flow.service';
import { OnboardingFailure, onboardingFailure } from '../../services/invite-flow-errors';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { TEAM_ROLE } from '../../services/route-access';
import { INVITE_TERMS_VERSION, InviteOnboardingContext } from '../../types/invite-flow.types';
import { applyMaskedPhoneInput, formatPhoneDisplay, phoneDigits } from '../../utils/phone-mask';
import { homeRouteForRole } from '../../utils/home-route';

/** Same pattern as the owner onboarding and the old accept page: DDD + number. */
const PHONE_PATTERN = /^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$|^\d{10,11}$/;

type Step = 1 | 2 | 3;
type Mode = 'loading' | 'wizard' | 'driver' | 'blocked';

const TOTAL_STEPS = 3;

const MANAGER_PLACES: readonly DonePlace[] = [
  { icon: 'car', name: 'Frota' },
  { icon: 'key', name: 'Aluguéis' },
  { icon: 'driver', name: 'Motoristas' },
];

/**
 * Manager onboarding behind an invite: `/convite/cadastro`, guarded by "has onboarding token".
 *
 * 1. Seus dados - name and phone from `GET /invite-onboarding`; editable ONLY when the backend
 *    says `identityEditable`, otherwise read-only (the CPF-verified identity is not ours to edit).
 * 2. Termos e privacidade - the checkbox is the consent; submitting it calls `POST manager`.
 * 3. Tudo pronto - the returned ACCESS token is already stored through the normal login path.
 *
 * A person of the team (`STAFF`) goes through the same three steps and the same `POST manager`.
 */
@Component({
  selector: 'app-manager-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AlertBanner,
    ReactiveFormsModule,
    FormField,
    FieldControl,
    DriverOnboarding,
    InviteConsent,
    InviteDone,
    InviteLook,
    InvitePoints,
    InviteRegistration,
    InviteSituation,
    OwnerTermsStep,
    PageLoader,
  ],
  templateUrl: './manager-onboarding.html',
})
export class ManagerOnboarding implements OnInit {
  private readonly flow = inject(InviteFlowService);
  private readonly onboardingToken = inject(InviteOnboardingTokenStore);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly fb = inject(FormBuilder);
  private readonly injector = inject(Injector);

  protected readonly totalSteps = TOTAL_STEPS;
  protected readonly managerPlaces = MANAGER_PLACES;

  protected readonly mode = signal<Mode>('loading');
  protected readonly step = signal<Step>(1);
  protected readonly context = signal<InviteOnboardingContext | null>(null);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly termsError = signal(false);
  protected readonly blockedMessage = signal('');
  /** First name shown on the last step. */
  protected readonly firstName = signal('');

  protected readonly companyName = computed(() => this.context()?.companyName ?? '');
  protected readonly roleLabel = computed(() => this.context()?.roleLabel ?? '');
  protected readonly editable = computed(() => this.context()?.identityEditable === true);
  /**
   * Proprietário de veículo que aceitou por CPF: o backend o deixa em ONBOARDING até aceitar a
   * versão dos termos (`POST /invite-onboarding/manager`, o mesmo do gerente). Ele vê SÓ o passo
   * dos termos; nome e telefone seguem os do convite. Se o backend recusar um deles, o passo 1
   * abre para corrigir (o `fail` de sempre).
   */
  protected readonly isOwner = computed(() => this.context()?.role === 'VEHICLE_OWNER');
  /** FEAT-0864: a person of the team gives the same data as the manager and enters on `/inicio`. */
  protected readonly isTeam = computed(() => this.context()?.role === TEAM_ROLE);
  /** Voltar só existe quando há um passo 1 visto: o proprietário começa nos termos. */
  protected readonly canGoBack = computed(() => !this.isOwner() || this.sawStepOne());
  private readonly sawStepOne = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    terms: [false],
  });
  /** The white card repeats what is being typed. */
  protected readonly typedName = toSignal(this.form.controls.name.valueChanges, {
    initialValue: '',
  });
  protected readonly typedPhone = toSignal(this.form.controls.phone.valueChanges, {
    initialValue: '',
  });

  protected readonly lead = computed(() => {
    if (this.step() === 2) return 'O resumo do que importa. O texto completo está nos links.';
    return this.editable()
      ? `Confira como ${this.companyName()} vai ver você. Pode corrigir o que estiver errado.`
      : `Estes são os dados que ${this.companyName()} informou no convite.`;
  });
  protected readonly termsPoints = computed<readonly InvitePoint[]>(() => [
    {
      icon: 'eye',
      title: 'Quem vê seus dados',
      text: `${this.companyName()} vê seu nome, e-mail e telefone para trabalhar com você.`,
    },
    {
      icon: 'shield-check',
      title: 'Seu CPF',
      text: 'Seu CPF serve para confirmar quem você é. Ele não aparece para outros membros.',
    },
    {
      icon: 'logout',
      title: this.isTeam() ? 'Para sair' : 'Sair quando quiser',
      text: this.isTeam()
        ? 'Para sair da empresa, fale com o dono dela.'
        : 'Você pode sair da empresa quando quiser, em Membros.',
    },
  ]);

  protected readonly nameMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu nome completo.',
    minlength: 'Informe seu nome completo.',
    server: 'Confira seu nome completo.',
  };
  protected readonly phoneMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu telefone.',
    pattern: 'Confira o telefone com o DDD, como (11) 91234-5678.',
    server: 'Confira o telefone com o DDD, como (11) 91234-5678.',
  };

  ngOnInit(): void {
    this.flow.loadOnboarding().subscribe({
      next: (context) => this.start(context),
      error: (err: unknown) => this.block(err),
    });
  }

  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phone);
  }

  protected next(): void {
    if (this.step() !== 1) return;
    const { name, phone } = this.form.controls;
    // Read-only identity is not validated: the user cannot fix it, and the backend has the last word.
    if (this.editable() && (name.invalid || phone.invalid)) {
      name.markAsTouched();
      phone.markAsTouched();
      return;
    }
    this.errorMessage.set(null);
    this.step.set(2);
  }

  protected back(): void {
    if (this.step() === 2 && !this.submitting()) this.step.set(1);
  }

  protected acceptTerms(): void {
    if (this.submitting() || this.step() !== 2) return;
    if (!this.form.controls.terms.value) {
      this.termsError.set(true);
      return;
    }
    this.termsError.set(false);
    this.errorMessage.set(null);
    const { phone } = this.form.controls;
    // The owner starts on the terms: a stored phone that does not fit is corrected before it is sent.
    if (this.editable() && phone.value && phone.invalid) {
      phone.markAsTouched();
      this.sawStepOne.set(true);
      this.step.set(1);
      return;
    }
    this.submitting.set(true);

    const raw = this.form.getRawValue();
    const name = raw.name.trim();
    this.flow
      .submitManager({
        name,
        // Masked display value, as the backend gave it, when the identity is read-only.
        phone: this.editable() ? phoneDigits(raw.phone) : raw.phone,
        acceptedTermsVersion: INVITE_TERMS_VERSION,
      })
      .subscribe({
        next: (response) => {
          this.submitting.set(false);
          const context = this.context();
          this.flow.signIn(
            response.accessToken,
            { name: context?.companyName ?? '', role: context?.role ?? 'MANAGER' },
            name,
          );
          this.onboardingToken.clear();
          if (this.isOwner()) {
            // Nada a apresentar num "Tudo pronto" de gerente: a área dele é a próxima tela.
            this.goToDashboard();
            return;
          }
          this.firstName.set(name.split(/\s+/)[0] ?? '');
          this.step.set(3);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.fail(err);
        },
      });
  }

  protected goToDashboard(): void {
    // A casa do papel: o painel do gerente, a área (/proprietario) do proprietário de veículo.
    const home = homeRouteForRole(this.context()?.role ?? 'MANAGER');
    void this.router.navigate([home], { replaceUrl: true }).then((ok) => {
      // A guard refused: a full reload re-decides with the new session.
      if (!ok) this.document.defaultView?.location.assign('/');
    });
  }

  private start(context: InviteOnboardingContext): void {
    this.context.set(context);
    if (context.role !== 'MANAGER' && !this.isTeam() && !this.isOwner()) {
      // The DRIVER wizard is its own component (CNH + address; no terms step).
      this.mode.set('driver');
      return;
    }
    const phoneIsConcrete = /^[\d\s()+-]+$/.test(context.prefill.phoneMasked ?? '');
    this.form.patchValue({
      name: context.prefill.name ?? '',
      // A masked number ("(11) 9****-4321") cannot be submitted, so an editable field starts empty.
      phone:
        !context.identityEditable || phoneIsConcrete
          ? formatPhoneDisplay(context.prefill.phoneMasked)
          : '',
    });
    if (!context.identityEditable) {
      this.form.controls.name.disable();
      this.form.controls.phone.disable();
    }
    if (context.role === 'VEHICLE_OWNER') this.step.set(2);
    this.mode.set('wizard');
  }

  /** The driver wizard says it cannot go on (revoked token, already done, other role). */
  protected onDriverBlocked(message: string): void {
    this.blockedMessage.set(message);
    this.mode.set('blocked');
  }

  private block(err: unknown): void {
    const failure = onboardingFailure(err);
    this.blockedMessage.set(failure.message);
    this.forget(failure.kind);
    this.mode.set('blocked');
  }

  /** A dead token opens nothing: it leaves the tab, so a reload does not come back to this screen. */
  private forget(kind: OnboardingFailure['kind']): void {
    if (kind === 'revoked' || kind === 'expired') this.onboardingToken.clear();
  }

  private fail(err: unknown): void {
    const failure = onboardingFailure(err);
    switch (failure.kind) {
      case 'field': {
        const flag = () => {
          const control = this.form.controls[failure.field];
          control.setErrors({ server: true });
          control.markAsTouched();
        };
        flag();
        this.sawStepOne.set(true);
        this.step.set(1);
        // O proprietário vinha da tela escura dos termos: o passo 1 monta agora, e o
        // `[formControl]` revalida ao ligar, apagando o erro do servidor. Marca de novo depois.
        afterNextRender(flag, { injector: this.injector });
        return;
      }
      case 'terms':
        this.errorMessage.set(failure.message);
        return;
      case 'wrong-role':
      case 'revoked':
      case 'expired':
      case 'done':
        this.forget(failure.kind);
        this.blockedMessage.set(failure.message);
        this.mode.set('blocked');
        return;
      default:
        this.errorMessage.set(failure.message);
    }
  }
}
