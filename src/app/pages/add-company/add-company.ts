import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { Subject, catchError, map, of, switchMap, throwIfEmpty } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { OnboardingPathBar } from '../../components/onboarding-path/onboarding-path-bar';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { AddCompanyService } from '../../services/add-company.service';
import { AddCompanyBoard } from './add-company-board';
import { UiNext } from '../../services/ui-next.service';
import { ApiErrorService } from '../../services/api-error.service';
import { CHECKOUT_PLAN_CODE_KEY } from '../../services/billing.service';
import { CepService } from '../../services/cep.service';
import { CompanySelectionService } from '../../services/company-selection.service';
import { SessionService } from '../../services/session.service';
import {
  AddCompanyOwnership,
  AddCompanyPayer,
  AdditionalCompanyPricing,
  CreateAdditionalCompanyRequest,
  CreateAdditionalCompanyResponse,
} from '../../types/add-company.types';
import { applyMaskedCepInput, normalizeCep } from '../../utils/cep-mask';
import {
  applyMaskedDocumentInput,
  cnpjShapeValidator,
  cpfShapeValidator,
  maskCnpj,
  maskCpf,
  normalizeCpf,
  normalizeDocument,
} from '../../utils/document-mask';
import { cnpjValidator } from '../../utils/validators/cnpj.validator';
import { cpfValidator } from '../../utils/validators/cpf.validator';
import { homeRouteForRole } from '../../utils/home-route';
import { discountWhile, formatBrl, planCapLabel } from '../../utils/add-company-copy';
import { ADD_COMPANY_STEP_TITLES, AddCompanyStepKey, addCompanySteps } from './add-company-steps';

const PRICING_FALLBACK = 'Não foi possível carregar os planos.';
const CREATE_FALLBACK = 'Não foi possível adicionar a locadora. Tente novamente.';
const SWITCH_FALLBACK = 'A locadora foi criada, mas não foi possível entrar nela. Tente novamente.';
const REQUIRED = 'Campo obrigatório.';

type Phase = 'steps' | 'invite-sent';

/** One plan card: "Pro / Até 25 carros / R$ 134,91 / era R$ 149,90". */
interface PlanCard {
  code: string;
  name: string;
  cap: string;
  price: string;
  was: string;
}

/**
 * "Adicionar locadora" (canvas "Adicionar locadora (08/12)", row v2): one step per screen, in
 * the onboarding window and with its "Passo X de N" bar; "Cancelar" on every step and "Voltar"
 * from the 2nd. Card only: the last step hands over to the Stripe checkout URL the API returns,
 * in this tab, after switching the session to the new company (the return lands in it). When
 * the owner pays, step 4 sends the invite and the screen becomes "Convite enviado".
 *
 * The normal onboarding is untouched: this page only borrows its bar and its field patterns.
 */
@Component({
  selector: 'app-add-company',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AddCompanyBoard, ReactiveFormsModule, NgTemplateOutlet, AlertBanner, FormField, FieldControl, OnboardingPathBar],
  templateUrl: './add-company.html',
  styles: `
    :host { display: block; height: 100%; }
    app-add-company-board { position: fixed; inset: 0; z-index: 100; overflow-y: auto; }
    .step-in { animation: add-company-in 320ms cubic-bezier(0.32, 0.72, 0, 1) both; }
    @keyframes add-company-in {
      from { opacity: 0; transform: translateX(24px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @media (prefers-reduced-motion: reduce) { .step-in { animation: none; } }
  `,
})
export class AddCompany implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly service = inject(AddCompanyService);
  private readonly cep = inject(CepService);
  private readonly companySelection = inject(CompanySelectionService);
  private readonly layout = inject(LayoutStore);
  private readonly session = inject(SessionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly newLook = inject(UiNext).on;
  protected readonly self: AddCompany = this;

  /** Same field as the onboarding's "Criar sua conta": 16px text (no iOS zoom), 44px target. */
  readonly inputClass =
    'w-full min-h-11 px-4 py-2.5 border rounded-lg text-base bg-transparent text-fg-body transition-shadow ' +
    'focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent';

  readonly phase = signal<Phase>('steps');
  readonly ownership = signal<AddCompanyOwnership | null>(null);
  readonly payer = signal<AddCompanyPayer | null>(null);
  readonly planCode = signal<string | null>(null);
  protected readonly stepIndex = signal(0);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** "Escolha uma opção." under a radio group the person tried to skip. */
  readonly choiceError = signal(false);

  protected readonly pricing = signal<AdditionalCompanyPricing[]>([]);
  readonly pricingLoading = signal(true);
  readonly pricingError = signal<string | null>(null);

  readonly cepHint = signal('Preenche o endereço sozinho.');
  readonly hasCnpj = signal(false);

  /** Company already created on the server: a retry never POSTs a second one. */
  private readonly created = signal<CreateAdditionalCompanyResponse | null>(null);
  /** The company the person was in when the flow opened ("Voltar para a Locadora Exemplo"). */
  readonly previousCompanyName = this.layout.selectedTenant().name;

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    hasCnpj: [false],
    cnpj: [''],
    ownerCpf: [''],
    cep: ['', [Validators.required, Validators.pattern(/^\d{5}-\d{3}$/)]],
    street: ['', [Validators.required, Validators.maxLength(180)]],
    number: ['', [Validators.required, Validators.maxLength(20)]],
    complement: ['', [Validators.maxLength(120)]],
    district: ['', [Validators.maxLength(120)]],
    city: ['', [Validators.required, Validators.maxLength(120)]],
    uf: ['', [Validators.required, Validators.pattern(/^[A-Za-z]{2}$/)]],
    ownerEmail: [''],
  });

  /** The form as a signal, so the summaries below follow what was typed. */
  readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  readonly m = {
    name: { required: 'Nome da empresa é obrigatório.' },
    cnpj: {
      required: 'Informe o CNPJ.',
      cnpjShape: 'CNPJ inválido. Use 14 caracteres, como 00.000.000/0000-00.',
      cnpjInvalid: 'CNPJ inválido. Confira os caracteres digitados.',
    },
    cpf: {
      required: 'CPF é obrigatório.',
      cpfShape: 'CPF inválido. Use o formato 000.000.000-00.',
      cpfInvalid: 'CPF inválido.',
    },
    required: { required: REQUIRED },
    cep: { required: REQUIRED, pattern: 'CEP inválido (00000-000).' },
    uf: { required: REQUIRED, pattern: 'Use 2 letras (ex.: SP).' },
    email: { required: 'Informe o e-mail do dono.', email: 'Informe um e-mail válido.' },
  } as const;

  protected readonly steps = computed(() => addCompanySteps(this.ownership(), this.payer()));
  protected readonly total = computed(() => this.steps().length);
  protected readonly step = computed<AddCompanyStepKey>(
    () => this.steps()[Math.min(this.stepIndex(), this.steps().length - 1)],
  );
  protected readonly stepNumber = computed(() =>
    this.phase() === 'invite-sent' ? this.total() : this.stepIndex() + 1,
  );
  protected readonly stepTitle = computed(() =>
    this.phase() === 'invite-sent' ? ADD_COMPANY_STEP_TITLES.planPayer : ADD_COMPANY_STEP_TITLES[this.step()],
  );
  protected readonly stepLabel = computed(() => `Passo ${this.stepNumber()} de ${this.total()}`);
  protected readonly isLastStep = computed(() => this.stepIndex() === this.total() - 1);
  readonly thirdParty = computed(() => this.ownership() === 'THIRD_PARTY');
  /** "CPF do dono" only for someone else's company without CNPJ; mine stays on my CPF. */
  readonly needsOwnerCpf = computed(() => this.thirdParty() && !this.hasCnpj());

  readonly planCards = computed<PlanCard[]>(() =>
    this.pricing().map((p) => ({
      code: p.planCode,
      name: p.name,
      cap: planCapLabel(p.planCode),
      price: formatBrl(p.discountedPrice),
      was: `era ${formatBrl(p.fullPrice)}`,
    })),
  );

  private readonly selectedPlan = computed(
    () => this.pricing().find((p) => p.planCode === this.planCode()) ?? null,
  );

  /** "R$ 134,91/mês" of the chosen plan (the payer cards and the plan line repeat it). */
  readonly monthly = computed(() => {
    const plan = this.selectedPlan();
    return plan ? `${formatBrl(plan.discountedPrice)}/mês` : '';
  });
  protected readonly discountNote = computed(() => {
    const plan = this.selectedPlan();
    return plan ? discountWhile(plan.discountPercent, 'você') : '';
  });

  /** Payment summary (v2·5 and v2·8). */
  readonly summary = computed(() => {
    const plan = this.selectedPlan();
    if (!plan) return null;
    const cap = planCapLabel(plan.planCode);
    const values = this.values();
    const cnpj = values.cnpj;
    const companyInvoice = this.ownership() === 'SELF' && this.hasCnpj() && cnpj;
    return {
      company: values.name.trim(),
      plan: cap ? `Plano ${plan.name} · ${cap}` : `Plano ${plan.name}`,
      today: `Hoje: ${formatBrl(plan.discountedPrice)}`,
      later: `Depois, ${formatBrl(plan.discountedPrice)}/mês ${discountWhile(plan.discountPercent, 'você')}`,
      invoice: companyInvoice
        ? `No nome da locadora, CNPJ ${cnpj}.`
        : 'No seu nome, com o CPF ou CNPJ do seu cadastro.',
    };
  });

  /** "Convite enviado" (v2·6). */
  readonly invite = computed(() => {
    const plan = this.selectedPlan();
    const created = this.created();
    const values = this.values();
    return {
      email: values.ownerEmail.trim(),
      companyName: created?.companyName || values.name.trim(),
      planTitle: plan ? `Assinatura ${plan.name}, paga pelo dono` : '',
      planDetail: plan
        ? `${formatBrl(plan.discountedPrice)}/mês ${discountWhile(plan.discountPercent, 'você')}`
        : '',
    };
  });

  protected readonly nextLabel = computed(() => {
    if (!this.isLastStep()) return 'Continuar';
    return this.step() === 'payment' ? 'Pagar com cartão' : 'Enviar convite';
  });

  private lastCep = '';
  private readonly cepQueries = new Subject<string>();

  ngOnInit(): void {
    this.form.controls.hasCnpj.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        this.hasCnpj.set(value);
        this.applyDocumentValidators();
      });
    this.cepQueries
      .pipe(
        switchMap((digits) =>
          this.cep.lookup(digits).pipe(
            map((result) => ({ digits, result })),
            catchError(() => of({ digits, result: null })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ digits, result }) => {
        if (!result) {
          this.cepHint.set('CEP não encontrado. Preencha o endereço à mão.');
          return;
        }
        this.lastCep = digits;
        this.cepHint.set('Preenche o endereço sozinho.');
        const f = this.form.controls;
        this.form.patchValue({
          street: result.street || f.street.value,
          district: result.district || f.district.value,
          city: result.city || f.city.value,
          uf: result.uf || f.uf.value,
        });
        if (!f.number.value.trim()) {
          this.host.nativeElement.querySelector<HTMLElement>('#ac-number')?.focus();
        }
      });
    this.loadPricing();
  }

  loadPricing(): void {
    this.pricingLoading.set(true);
    this.pricingError.set(null);
    this.service
      .pricing()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.pricing.set(rows);
          this.pricingLoading.set(false);
        },
        error: (err: unknown) => {
          this.pricingLoading.set(false);
          this.pricingError.set(this.apiErrors.messageFor(err, PRICING_FALLBACK));
        },
      });
  }

  chooseOwnership(value: AddCompanyOwnership): void {
    this.ownership.set(value);
    this.choiceError.set(false);
    // SELF has no payer question: "Eu pago" by definition.
    if (value === 'SELF') this.payer.set('ME');
    else if (this.payer() === 'ME' && this.stepIndex() === 0) this.payer.set(null);
    this.applyDocumentValidators();
  }

  choosePlan(code: string): void {
    this.planCode.set(code);
    this.choiceError.set(false);
  }

  choosePayer(value: AddCompanyPayer): void {
    this.payer.set(value);
    this.choiceError.set(false);
  }

  onCnpjInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cnpj, maskCnpj);
  }

  onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.ownerCpf, maskCpf);
  }

  onCepInput(event: Event): void {
    applyMaskedCepInput(event, this.form.controls.cep);
    const digits = normalizeCep(this.form.controls.cep.value);
    if (digits.length === 8 && digits !== this.lastCep) {
      this.cepHint.set('Buscando endereço…');
      this.cepQueries.next(digits);
    }
  }

  /** Visual novo (uma página só): valida cada passo do caminho e, com tudo certo, envia. */
  submitAll(): void {
    if (this.busy()) return;
    this.error.set(null);
    this.choiceError.set(false);
    for (let i = 0; i < this.total(); i++) {
      this.stepIndex.set(i);
      if (!this.stepIsValid()) return;
    }
    this.submit();
  }

  protected back(): void {
    if (this.busy() || this.stepIndex() === 0) return;
    this.error.set(null);
    this.choiceError.set(false);
    this.stepIndex.update((i) => i - 1);
  }

  protected next(): void {
    if (this.busy()) return;
    this.error.set(null);
    if (!this.stepIsValid()) return;
    if (this.isLastStep()) {
      this.submit();
      return;
    }
    this.stepIndex.update((i) => i + 1);
  }

  cancel(): void {
    if (this.busy()) return;
    void this.router.navigate([homeRouteForRole(this.session.getCompanyRoleFromToken())]);
  }

  /** "Ir para a Locadora Rota Sul": into the new company, where the waiting sheet shows. */
  goToCreated(): void {
    const created = this.created();
    if (!created || this.busy()) return;
    this.enter(created, true);
  }

  /** "Voltar para a Locadora Exemplo": stays where the person was. */
  backToPrevious(): void {
    void this.router.navigate([homeRouteForRole(this.session.getCompanyRoleFromToken())]);
  }

  /** Validates the CURRENT step only; marks what blocks it so the messages show. */
  private stepIsValid(): boolean {
    const f = this.form.controls;
    switch (this.step()) {
      case 'ownership':
        if (!this.ownership()) {
          this.choiceError.set(true);
          return false;
        }
        return true;
      case 'data': {
        const controls = [f.name, f.cnpj, f.ownerCpf, f.cep, f.street, f.number, f.complement, f.district, f.city, f.uf];
        controls.forEach((c) => c.markAsTouched());
        const invalid = controls.find((c) => c.invalid);
        if (invalid) {
          this.host.nativeElement.querySelector<HTMLElement>('.ng-invalid[id]')?.focus();
          return false;
        }
        return true;
      }
      case 'email':
        f.ownerEmail.setValidators([Validators.required, Validators.email, Validators.maxLength(180)]);
        f.ownerEmail.updateValueAndValidity({ emitEvent: false });
        f.ownerEmail.markAsTouched();
        return f.ownerEmail.valid;
      case 'plan':
        if (!this.planCode()) {
          this.choiceError.set(true);
          return false;
        }
        return true;
      case 'planPayer':
        if (!this.planCode() || !this.payer()) {
          this.choiceError.set(true);
          return false;
        }
        return true;
      case 'payment':
        return this.selectedPlan() !== null;
    }
  }

  private applyDocumentValidators(): void {
    const { cnpj, ownerCpf } = this.form.controls;
    if (this.hasCnpj()) {
      cnpj.setValidators([Validators.required, cnpjShapeValidator(), cnpjValidator()]);
    } else {
      cnpj.clearValidators();
    }
    if (this.needsOwnerCpf()) {
      ownerCpf.setValidators([Validators.required, cpfShapeValidator(), cpfValidator()]);
    } else {
      ownerCpf.clearValidators();
    }
    cnpj.updateValueAndValidity({ emitEvent: false });
    ownerCpf.updateValueAndValidity({ emitEvent: false });
  }

  private request(): CreateAdditionalCompanyRequest {
    const r = this.form.getRawValue();
    const thirdParty = this.thirdParty();
    const clean = (v: string) => v.trim();
    return {
      ownership: thirdParty ? 'THIRD_PARTY' : 'SELF',
      company: {
        name: clean(r.name),
        hasCnpj: r.hasCnpj,
        ...(r.hasCnpj ? { cnpj: normalizeDocument(r.cnpj) } : {}),
        ...(!r.hasCnpj && thirdParty ? { ownerCpf: normalizeCpf(r.ownerCpf) } : {}),
        address: {
          cep: clean(r.cep),
          street: clean(r.street),
          number: clean(r.number),
          complement: clean(r.complement),
          district: clean(r.district),
          city: clean(r.city),
          uf: clean(r.uf).toUpperCase(),
        },
      },
      ...(thirdParty ? { ownerEmail: clean(r.ownerEmail) } : {}),
      planCode: this.planCode() ?? '',
      payer: thirdParty ? (this.payer() ?? 'ME') : 'ME',
    };
  }

  private submit(): void {
    const existing = this.created();
    if (existing) {
      this.afterCreate(existing);
      return;
    }
    this.busy.set(true);
    const request = this.request();
    this.service.create(request).subscribe({
      next: (created) => {
        this.created.set(created);
        this.service.writeReturnNote({
          companyId: created.companyId,
          companyName: created.companyName,
          previousCompanyName: this.previousCompanyName,
          ownerEmail: request.ownerEmail ?? null,
        });
        this.afterCreate(created);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(this.apiErrors.messageFor(err, CREATE_FALLBACK));
      },
    });
  }

  private afterCreate(created: CreateAdditionalCompanyResponse): void {
    if (created.status === 'AWAITING_OWNER') {
      this.busy.set(false);
      // The new company joins "Suas empresas" now; the switch waits for "Ir para…".
      this.companySelection.refreshCompaniesFromMe().subscribe({
        next: () => this.layout.refreshTenants(),
        error: () => void 0,
      });
      this.phase.set('invite-sent');
      return;
    }
    this.enter(created, false);
  }

  /**
   * Switches the session to the new company (`/auth/select-company`, then the list from
   * `/auth/me`), and either opens it (`navigate`) or hands the tab over to the card checkout.
   */
  private enter(created: CreateAdditionalCompanyResponse, navigate: boolean): void {
    this.busy.set(true);
    this.error.set(null);
    this.companySelection
      .select(created.companyId)
      .pipe(
        switchMap(() => this.companySelection.refreshCompaniesFromMe()),
        // Empty = the session changed during the switch: same answer as a failed switch.
        throwIfEmpty(),
      )
      .subscribe({
        next: () => {
          const tenant = {
            id: created.companyId,
            name: created.companyName,
            role: this.session.getCompanyRoleFromToken() ?? '',
            initial: created.companyName ? created.companyName.charAt(0).toUpperCase() : 'C',
          };
          const checkoutUrl = created.checkoutUrl?.trim() ?? '';
          if (navigate || !checkoutUrl) {
            // No checkout URL: the new company's waiting sheet offers "Pagar com cartão".
            this.layout.enterCreatedCompany(tenant, true);
            return;
          }
          const plan = this.planCode();
          if (plan) this.session.setItem(CHECKOUT_PLAN_CODE_KEY, plan);
          this.layout.enterCreatedCompany(tenant, false);
          this.service.goToCheckout(checkoutUrl);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.apiErrors.messageFor(err, SWITCH_FALLBACK));
        },
      });
  }
}
