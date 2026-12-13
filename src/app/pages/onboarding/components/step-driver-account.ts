import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DriverOnboardingPayload } from '../onboarding.types';
import { LicenseCategory } from '../../../types/driver.types';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { stripDigits } from '../../../utils/format';
import {
  applyMaskedDocumentInput,
  cpfShapeValidator,
  maskCpf,
  normalizeCpf,
} from '../../../utils/document-mask';
import { cpfValidator } from '../../../utils/validators/cpf.validator';
import { applyMaskedPhoneInput } from '../../../utils/phone-mask';

const PHONE_PATTERN = /^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$|^\d{10,11}$/;
const LICENSE_PATTERN = /^[A-Z0-9]{11}$/;
const CATEGORIES: readonly LicenseCategory[] = ['A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE'];

/**
 * Motorista independente, passo 1 de 2, "Seus dados" (canvas "Motorista independente" v2 de
 * 11/12): nome, CPF, telefone e a CNH numa tela só. O CEP do canvas ficou de fora: a UF do carro
 * (fase 2) é que diz em qual Detran consultar multa.
 *
 * Mesmos campos, máscaras e validadores do `step-account` (nome, CPF, telefone) e do cadastro de
 * motorista (`driver-form`: CNH com 11 caracteres, categoria, vencimento). Emite o corpo de
 * `POST /onboarding/driver/finish` já limpo: só dígitos no CPF e no telefone.
 */
@Component({
  selector: 'app-step-driver-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl],
  template: `
    <h2 class="text-xl font-bold text-gray-900 dark:text-fg mb-1 focus:outline-none" tabindex="-1">
      Seus dados
    </h2>
    <p class="text-sm text-gray-600 dark:text-fg-muted mb-6">
      Com a CNH a gente avisa antes de ela vencer. O telefone é para o suporte falar com você.
    </p>

    <form [formGroup]="form" class="space-y-4" (ngSubmit)="$event.preventDefault()">
      <app-form-field
        label="Nome completo"
        controlId="obd-name"
        [required]="true"
        [control]="form.controls.name"
        [messages]="nameMessages"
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

      <app-form-field
        label="CPF"
        controlId="obd-cpf"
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
        controlId="obd-phone"
        [required]="true"
        [control]="form.controls.phone"
        [messages]="phoneMessages"
      >
        <input
          appFieldControl
          formControlName="phone"
          type="tel"
          autocomplete="tel"
          inputmode="tel"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          placeholder="(00) 00000-0000"
          maxlength="15"
          (input)="onPhoneInput($event)"
        />
      </app-form-field>

      <app-form-field
        label="Número da CNH"
        controlId="obd-cnh"
        [required]="true"
        [control]="form.controls.licenseNumber"
        [messages]="licenseNumberMessages"
      >
        <input
          appFieldControl
          formControlName="licenseNumber"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base tracking-wider transition-shadow
                 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          placeholder="Ex: A1B2C3D4E5F"
          maxlength="11"
          (input)="onLicenseInput($event)"
        />
      </app-form-field>

      <div class="grid grid-cols-2 gap-3">
        <app-form-field
          label="Categoria"
          controlId="obd-cnh-category"
          [required]="true"
          [control]="form.controls.licenseCategory"
          [messages]="licenseCategoryMessages"
        >
          <select
            appFieldControl
            formControlName="licenseCategory"
            class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base bg-surface transition-shadow
                   focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          >
            <option value="">—</option>
            @for (cat of categories; track cat) {
              <option [value]="cat">{{ cat }}</option>
            }
          </select>
        </app-form-field>

        <app-form-field
          label="Vencimento"
          controlId="obd-cnh-expiry"
          [required]="true"
          [control]="form.controls.licenseExpiry"
          [messages]="licenseExpiryMessages"
        >
          <input
            appFieldControl
            formControlName="licenseExpiry"
            type="date"
            class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base bg-surface transition-shadow
                   focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </app-form-field>
      </div>
    </form>
  `,
})
export class StepDriverAccount implements OnInit {
  /** Nome da conta Google (`googleName` de `GET /onboarding`), para não pedir de novo. */
  readonly googleName = input<string>('');
  readonly formChange = output<DriverOnboardingPayload>();
  readonly isValid = output<boolean>();

  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly categories = CATEGORIES;

  protected readonly nameMessages: Readonly<Record<string, string>> = {
    required: 'Nome é obrigatório.',
  };
  protected readonly cpfMessages: Readonly<Record<string, string>> = {
    required: 'CPF é obrigatório.',
    cpfShape: 'CPF inválido. Use o formato 000.000.000-00.',
    cpfInvalid: 'CPF inválido.',
  };
  protected readonly phoneMessages: Readonly<Record<string, string>> = {
    required: 'Telefone é obrigatório.',
    pattern: 'Telefone inválido. Use DDD + número.',
  };
  protected readonly licenseNumberMessages: Readonly<Record<string, string>> = {
    required: 'Informe o número da CNH.',
    pattern: 'A CNH deve ter 11 caracteres.',
  };
  protected readonly licenseCategoryMessages: Readonly<Record<string, string>> = {
    required: 'Selecione a categoria.',
  };
  protected readonly licenseExpiryMessages: Readonly<Record<string, string>> = {
    required: 'Informe o vencimento.',
  };

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    cpf: ['', [Validators.required, cpfShapeValidator(), cpfValidator()]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    licenseNumber: ['', [Validators.required, Validators.pattern(LICENSE_PATTERN)]],
    licenseCategory: ['' as LicenseCategory | '', Validators.required],
    licenseExpiry: ['', Validators.required],
  });

  ngOnInit(): void {
    const google = this.googleName().trim();
    if (google) {
      this.form.controls.name.setValue(google);
    }
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.emit());
    setTimeout(() => this.emit());
  }

  markAllTouched(): void {
    this.form.markAllAsTouched();
  }

  private emit(): void {
    const val = this.form.getRawValue();
    this.formChange.emit({
      name: val.name.trim(),
      cpf: normalizeCpf(val.cpf),
      phone: stripDigits(val.phone),
      licenseNumber: val.licenseNumber,
      licenseCategory: val.licenseCategory as LicenseCategory,
      licenseExpiry: val.licenseExpiry,
    });
    this.isValid.emit(this.form.valid);
  }

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cpf, maskCpf);
  }

  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phone);
  }

  /** Só letras e números, em maiúsculas, até 11: o mesmo do cadastro de motorista. */
  protected onLicenseInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const raw = el.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 11);
    if (el.value !== raw) {
      el.value = raw;
    }
    this.form.controls.licenseNumber.setValue(raw);
  }
}
