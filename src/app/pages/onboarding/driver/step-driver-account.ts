import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DriverOnboardingPayload } from '../onboarding.types';
import { LicenseCategory } from '../../../types/driver.types';
import { DateField } from '../../../components/core/date-field/date-field';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { serverErrorOf } from '../../../services/api-error';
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
const CONTROL =
  'w-full min-h-12 rounded-field border bg-[var(--field-fill,var(--color-surface))] px-4 text-base text-fg ' +
  'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400';
const CATEGORIES: readonly LicenseCategory[] = ['A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE'];

/**
 * Motorista com carro próprio, passo 1 de 2, "Seus dados" (prancha `MdoDados`): nome, CPF, telefone
 * e a CNH. O título e os botões são de `app-driver-signup`; aqui ficam só os campos.
 *
 * Emite o corpo de `POST /onboarding/driver/finish` já limpo: só dígitos no CPF e no telefone.
 */
@Component({
  selector: 'app-step-driver-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DateField, FieldBox, FieldControl, FormField, ReactiveFormsModule],
  template: `
    <form
      [formGroup]="form"
      class="grid gap-x-4 gap-y-5 md:grid-cols-2"
      (ngSubmit)="$event.preventDefault()"
    >
      <app-form-field
        class="md:col-span-2"
        label="Nome completo"
        controlId="obd-name"
        [required]="true"
        [control]="form.controls.name"
        [messages]="nameMessages"
        [hint]="fromGoogle() ? 'Veio da sua conta Google.' : ''"
      >
        <input
          appFieldControl
          formControlName="name"
          type="text"
          autocomplete="name"
          [class]="control"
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
          [class]="control"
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
          [class]="control"
          placeholder="(00) 00000-0000"
          maxlength="30"
          (input)="onPhoneInput($event)"
        />
      </app-form-field>

      <app-form-field
        class="md:col-span-2"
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
          [class]="control"
          placeholder="11 caracteres"
          maxlength="11"
          (input)="onLicenseInput($event)"
        />
      </app-form-field>

      <div class="grid grid-cols-2 items-start gap-4 md:col-span-2">
        <app-form-field
          label="Categoria"
          controlId="obd-cnh-category"
          [required]="true"
          [control]="form.controls.licenseCategory"
          [messages]="licenseCategoryMessages"
        >
          <app-field-box select>
            <select appFieldControl formControlName="licenseCategory" [class]="control">
              <option value="">Escolha</option>
              @for (cat of categories; track cat) {
                <option [value]="cat">{{ cat }}</option>
              }
            </select>
          </app-field-box>
        </app-form-field>

        <app-date-field
          label="Vencimento"
          controlId="obd-cnh-expiry"
          [value]="expiry()"
          [message]="expiryError()"
          (valueChange)="setExpiry($event)"
        />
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
  protected readonly control = CONTROL;
  /** The name is still the one that came from Google. */
  protected readonly fromGoogle = signal(false);
  protected readonly expiry = signal('');

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    cpf: ['', [Validators.required, cpfShapeValidator(), cpfValidator()]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    licenseNumber: ['', [Validators.required, Validators.pattern(LICENSE_PATTERN)]],
    licenseCategory: ['' as LicenseCategory | '', Validators.required],
    licenseExpiry: ['', Validators.required],
  });

  private readonly event = toSignal(this.form.events);
  protected readonly expiryError = computed(() => {
    this.event();
    const { licenseExpiry } = this.form.controls;
    if (!licenseExpiry.touched) return null;
    return licenseExpiry.value ? serverErrorOf(licenseExpiry) : 'Informe o vencimento.';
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

  protected setExpiry(value: string): void {
    this.expiry.set(value);
    this.form.controls.licenseExpiry.setValue(value);
  }

  private emit(): void {
    const val = this.form.getRawValue();
    this.fromGoogle.set(!!val.name && val.name === this.googleName().trim());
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
