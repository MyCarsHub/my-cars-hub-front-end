import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounce, distinctUntilChanged, map, of, Subject, switchMap, tap, timer } from 'rxjs';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { OnboardingData } from '../onboarding.types';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { stripDigits } from '../../../utils/format';
import {
  applyMaskedDocumentInput,
  cnpjShapeValidator,
  cpfShapeValidator,
  maskCnpj,
  maskCpf,
  normalizeCpf,
  normalizeDocument,
} from '../../../utils/document-mask';
import { cpfValidator } from '../../../utils/validators/cpf.validator';
import { cnpjValidator } from '../../../utils/validators/cnpj.validator';
import { applyMaskedPhoneInput, maskPhone } from '../../../utils/phone-mask';
import { SessionService } from '../../../services/session.service';
import { StepAccountDraftStore } from './step-account-draft';
import { CnpjLookupResponse, OnboardingService } from '../onboarding.service';

/** Where the public CNPJ prefill stands (FIX-0948, canvas OnbCnpj). */
type CnpjLookupState = 'idle' | 'searching' | 'found' | 'notFound';

/** Quiet time after the last keystroke before the public lookup runs. */
export const CNPJ_LOOKUP_DEBOUNCE_MS = 300;

const PHONE_PATTERN = /^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$|^\d{10,11}$/;

/**
 * Passo 1 de 4, "Criar sua conta": personal data and the company on ONE screen (canvas
 * "Onboarding: passos unificados (07/12)", OnbUnConta). It replaces the three screens that
 * asked for the same fields (`step-personal`, `step-company`, `step-document`) and keeps
 * their validators, masks and the shape of what they emitted, so the backend receives the
 * exact same payload.
 *
 * The name comes from the Google account (`googleName` of `GET /onboarding`) when the
 * onboarding row has none yet.
 *
 * CNPJ has been alphanumeric since July 2026 (12 alphanumeric positions + 2 numeric check
 * digits): the value stays a STRING end to end, never a number.
 */
@Component({
  selector: 'app-step-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl],
  template: `
    <h2 class="text-xl font-bold text-gray-900 dark:text-fg mb-1 focus:outline-none" tabindex="-1">
      Seus dados e a empresa
    </h2>
    <p class="text-sm text-gray-600 dark:text-fg-muted mb-6">
      Sem CNPJ, a empresa fica no seu CPF. O telefone é para o suporte falar com você.
    </p>

    <form [formGroup]="form" class="space-y-4" (ngSubmit)="$event.preventDefault()">
      <app-form-field
        label="Nome completo"
        controlId="ob-name"
        [required]="true"
        [control]="form.controls.name"
        [messages]="nameMessages"
        [describedByExtra]="nameFromGoogle() ? 'ob-name-google' : ''"
      >
        <input
          appFieldControl
          formControlName="name"
          type="text"
          autocomplete="name"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          placeholder="Seu nome completo"
        />
      </app-form-field>
      @if (nameFromGoogle()) {
        <p id="ob-name-google" class="-mt-2 text-[13px] leading-[18px] text-gray-500 dark:text-fg-subtle">
          Veio da sua conta Google.
        </p>
      }

      <app-form-field
        label="CPF"
        controlId="ob-cpf"
        [required]="true"
        [control]="form.controls.cpf"
        [messages]="cpfMessages"
      >
        <input
          appFieldControl
          formControlName="cpf"
          type="text"
          autocomplete="off"
          inputmode="numeric"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          placeholder="000.000.000-00"
          maxlength="14"
          (input)="onCpfInput($event)"
        />
      </app-form-field>

      <app-form-field
        label="Telefone"
        controlId="ob-phone"
        [required]="true"
        [control]="form.controls.phoneNumber"
        [messages]="phoneMessages"
      >
        <input
          appFieldControl
          formControlName="phoneNumber"
          type="tel"
          autocomplete="tel"
          inputmode="tel"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          placeholder="(00) 00000-0000"
          maxlength="30"
          (input)="onPhoneInput($event)"
        />
      </app-form-field>

      <app-form-field
        label="Nome da empresa"
        controlId="ob-company-name"
        [required]="true"
        [control]="form.controls.companyName"
        [messages]="companyNameMessages"
        [describedByExtra]="companyNameFromCnpj() ? 'ob-company-name-cnpj' : ''"
      >
        <input
          appFieldControl
          formControlName="companyName"
          type="text"
          autocomplete="organization"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          [class.bg-emerald-50]="companyNameFromCnpj()"
          [class.dark:bg-emerald-500/15]="companyNameFromCnpj()"
          placeholder="Ex: Locadora Silva"
        />
      </app-form-field>
      @if (companyNameFromCnpj()) {
        <p id="ob-company-name-cnpj" class="-mt-2 text-[13px] leading-[18px] text-emerald-800 dark:text-emerald-200">
          Preenchido pelo CNPJ
        </p>
      }

      <label
        class="flex min-h-11 items-center gap-3 px-4 py-3 rounded-lg cursor-pointer border transition-colors"
        [class]="
          hasCnpj()
            ? 'border-primary-500 bg-primary-low dark:bg-primary-500/15'
            : 'border-gray-200 bg-canvas dark:border-edge-strong'
        "
        for="ob-has-cnpj"
      >
        <input
          id="ob-has-cnpj"
          type="checkbox"
          formControlName="hasCnpj"
          class="w-5 h-5 shrink-0 accent-primary-500 rounded"
        />
        <span class="text-sm font-medium text-gray-700 dark:text-fg-soft">Minha empresa possui CNPJ</span>
      </label>

      @if (hasCnpj()) {
        <app-form-field
          label="CNPJ"
          controlId="ob-cnpj"
          [required]="true"
          [control]="form.controls.cnpj"
          [messages]="cnpjMessages"
        >
          <input
            appFieldControl
            formControlName="cnpj"
            type="text"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow uppercase
                   placeholder:normal-case
                   focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            placeholder="00.000.000/0000-00"
            maxlength="18"
            (input)="onCnpjInput($event)"
          />
        </app-form-field>
        <p id="ob-cnpj-lookup" class="-mt-2 text-[13px] leading-[18px] text-gray-500 dark:text-fg-subtle" aria-live="polite">
          @switch (cnpjLookup()) {
            @case ('searching') { Buscando o CNPJ… }
            @case ('found') {
              Achamos: <strong class="font-semibold text-gray-900 dark:text-fg">{{ foundName() }}</strong>{{ foundStatus() }}.
            }
            @case ('notFound') { Não achamos este CNPJ. Preencha o nome da empresa acima. }
          }
        </p>
      }
    </form>
  `,
})
export class StepAccount implements OnInit {
  readonly initialData = input<OnboardingData>({});
  /** `googleName` of `GET /onboarding`, used when the row has no name yet. Empty = none. */
  readonly googleName = input<string>('');
  readonly formChange = output<Partial<OnboardingData>>();
  readonly isValid = output<boolean>();

  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly draft = new StepAccountDraftStore(inject(SessionService));
  private readonly onboarding = inject(OnboardingService);

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly nameMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu nome completo.',
  };
  protected readonly cpfMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu CPF.',
    cpfShape: 'CPF inválido. Use o formato 000.000.000-00.',
    cpfInvalid: 'CPF inválido.',
  };
  protected readonly phoneMessages: Readonly<Record<string, string>> = {
    required: 'Informe seu telefone com DDD.',
    pattern: 'Telefone inválido. Use DDD + número.',
  };
  protected readonly companyNameMessages: Readonly<Record<string, string>> = {
    required: 'Informe o nome da empresa.',
  };
  protected readonly cnpjMessages: Readonly<Record<string, string>> = {
    required: 'Informe o CNPJ.',
    cnpjShape: 'CNPJ inválido. Use 14 caracteres, como 00.000.000/0000-00.',
    cnpjInvalid: 'CNPJ inválido. Confira os caracteres digitados.',
  };

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    cpf: ['', [Validators.required, cpfShapeValidator(), cpfValidator()]],
    phoneNumber: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    companyName: ['', Validators.required],
    hasCnpj: [false],
    cnpj: [''],
  });

  protected readonly hasCnpj = signal(false);

  /** Public CNPJ prefill (FIX-0948): runs on its own once the 14th valid character is typed. */
  protected readonly cnpjLookup = signal<CnpjLookupState>('idle');
  protected readonly foundName = signal('');
  /** `", ativa"`, `", baixada"`… straight from Receita, lower-cased; empty when unknown. */
  protected readonly foundStatus = signal('');
  /** "Preenchido pelo CNPJ" stays while the company name still holds what the lookup wrote. */
  protected readonly companyNameFromCnpj = signal(false);
  /** The value our last prefill wrote; the field is only refilled while it still holds it. */
  private prefilledCompanyName = '';
  /**
   * Every CNPJ edit and every "has CNPJ" toggle. `''` means "nothing to look up" and,
   * through the switchMap, cancels a lookup still in flight.
   */
  private readonly cnpjLookups = new Subject<string>();

  /** "Veio da sua conta Google." stays while the field still holds the Google name. */
  protected readonly nameFromGoogle = signal(false);

  ngOnInit(): void {
    const data = this.initialData();
    const google = this.googleName().trim();
    const name = data.name?.trim() ? data.name : google;
    // Backend returns RAW digits / document — re-mask on hydration so the fields show
    // `000.000.000-00`, `(00) 00000-0000` and `00.000.000/0000-00`. Validators normalize.
    this.form.patchValue({
      name,
      cpf: maskCpf(data.cpf ?? ''),
      phoneNumber: maskPhone(data.phoneNumber ?? ''),
      companyName: data.companyName ?? '',
      hasCnpj: data.hasCnpj ?? false,
      cnpj: maskCnpj(data.cnpj ?? ''),
    });
    // Recarregou no meio: o que foi digitado volta por cima do que veio do servidor.
    const saved = this.draft.read();
    if (saved) this.form.patchValue(saved);
    this.applyCnpjValidators(this.form.controls.hasCnpj.value);
    this.hasCnpj.set(this.form.controls.hasCnpj.value);
    this.nameFromGoogle.set(google !== '' && name === google);

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const val = this.form.getRawValue();
      this.applyCnpjValidators(val.hasCnpj);
      if (this.hasCnpj() !== val.hasCnpj) this.cnpjLookups.next(val.hasCnpj ? this.lookupKey() : '');
      this.hasCnpj.set(val.hasCnpj);
      this.nameFromGoogle.set(google !== '' && val.name === google);
      this.companyNameFromCnpj.set(
        this.prefilledCompanyName !== '' && val.hasCnpj && val.companyName === this.prefilledCompanyName,
      );
      this.draft.write(val);
      this.emit();
    });
    // O passo saiu da tela (conta criada, ou volta à escolha): o rascunho não serve mais.
    this.destroyRef.onDestroy(() => this.draft.clear());

    this.cnpjLookups
      .pipe(
        // An edit waits for the user to stop typing; "nothing to look up" cancels at once.
        debounce((cnpj) => timer(cnpj ? CNPJ_LOOKUP_DEBOUNCE_MS : 0)),
        distinctUntilChanged(),
        tap((cnpj) => this.cnpjLookup.set(cnpj ? 'searching' : 'idle')),
        switchMap((cnpj) =>
          cnpj
            ? this.onboarding.lookupCnpj(cnpj).pipe(map((result) => ({ cnpj, result })))
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((answer) => {
        if (answer) this.applyLookup(answer.result);
      });

    // The container is ready on the next tick; emit the hydrated state once there, so a
    // prefilled form is not judged by the empty one.
    setTimeout(() => this.emit());
  }

  /** Mark all fields touched so validation messages appear. */
  markAllTouched(): void {
    this.form.markAllAsTouched();
  }

  /**
   * Same shape the three old steps emitted: RAW digits for CPF and phone (a leading zero
   * survives as a string), the canonical CNPJ when declared, `''` when not.
   */
  private emit(): void {
    const val = this.form.getRawValue();
    this.formChange.emit({
      name: val.name,
      cpf: normalizeCpf(val.cpf),
      phoneNumber: stripDigits(val.phoneNumber),
      companyName: val.companyName,
      hasCnpj: val.hasCnpj,
      cnpj: val.hasCnpj ? normalizeDocument(val.cnpj) : '',
    });
    this.isValid.emit(this.form.valid);
  }

  private applyCnpjValidators(hasCnpj: boolean): void {
    const ctrl = this.form.controls.cnpj;
    if (hasCnpj) {
      ctrl.setValidators([Validators.required, cnpjShapeValidator(), cnpjValidator()]);
    } else {
      ctrl.clearValidators();
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /** Progressive CPF mask, caret preserved. */
  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cpf, maskCpf);
  }

  /** Progressive phone mask, caret preserved. */
  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phoneNumber);
  }

  /**
   * Progressive alphanumeric CNPJ mask, caret preserved. At 14 valid characters the
   * public lookup runs and fills the company name; the user can still edit it. Any
   * failure is a quiet "Não achamos", never an error: sign-up is never blocked by it.
   */
  protected onCnpjInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cnpj, maskCnpj);
    this.cnpjLookups.next(this.lookupKey());
  }

  /** Canonical CNPJ when it is complete and passes mod 11 with "has CNPJ" on; `''` otherwise. */
  private lookupKey(): string {
    const ctrl = this.form.controls.cnpj;
    const cnpj = normalizeDocument(ctrl.value);
    return this.form.controls.hasCnpj.value && cnpj.length === 14 && ctrl.valid ? cnpj : '';
  }

  /**
   * Shows what Receita has and fills the company name ONLY when it is empty or still holds
   * our previous prefill: what the user typed is never overwritten.
   */
  private applyLookup(result: CnpjLookupResponse): void {
    if (!result.found || !result.legalName) {
      this.cnpjLookup.set('notFound');
      return;
    }
    this.foundName.set(result.legalName);
    this.foundStatus.set(result.status ? `, ${result.status.toLowerCase()}` : '');
    this.cnpjLookup.set('found');
    const name = this.form.controls.companyName;
    if (name.value.trim() !== '' && name.value !== this.prefilledCompanyName) return;
    this.prefilledCompanyName = result.legalName;
    name.setValue(result.legalName);
    name.markAsTouched();
  }
}
