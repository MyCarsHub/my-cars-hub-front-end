import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AddressFields } from '../../components/address-fields/address-fields';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../components/core/button/button';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { clearServerErrors } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { DriverProfileService } from '../../services/driver-profile.service';
import { lostAnswer } from '../../services/lost-answer';
import { DriverProfileData, DriverProfileUpdate } from '../../types/driver-ledger.types';
import { maskCep } from '../../utils/cep-mask';
import {
  applyMaskedPhoneInput,
  formatPhoneDisplay,
  phoneDigits,
  phoneFormatValidator,
} from '../../utils/phone-mask';

const LOST =
  'Ficamos sem resposta e não sabemos se a mudança foi salva. Confira os dados no seu perfil. Se não mudaram, salve outra vez: nada se repete.';

/**
 * Phone and address, the two things a driver edits about himself (`PUT /v1/driver/profile`).
 * Nothing else is in the body: name, e-mail, document and CNH are not his to change here.
 */
@Component({
  selector: 'app-driver-contact-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AddressFields, AlertBanner, BottomSheet, Button, FieldControl, FormField, ReactiveFormsModule],
  template: `
    <app-bottom-sheet
      title="Contato e endereço"
      [subtitle]="subtitle()"
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <form
        id="driver-contact-form"
        novalidate
        class="grid gap-5"
        [formGroup]="form"
        (ngSubmit)="save()"
        data-edit-form
      >
        @if (failed(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <app-form-field
          label="Telefone"
          controlId="driver-phone"
          [required]="true"
          [control]="form.controls.phone"
          [messages]="phoneMessages"
        >
          <input
            appFieldControl
            formControlName="phone"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            maxlength="30"
            placeholder="(00) 00000-0000"
            (input)="onPhoneInput($event)"
            class="w-full min-h-12 rounded-xl border bg-surface-muted px-4 text-base text-fg-body tabular-nums
                   placeholder:text-fg-faint focus:ring-2 focus:ring-primary-600 focus:border-primary-600"
          />
        </app-form-field>
        <app-address-fields
          idPrefix="driver"
          [group]="form.controls.address"
          [required]="addressStarted()"
          [messages]="addressMessages"
          [limits]="limits"
          (input)="refreshAddressRequirement()"
          (change)="refreshAddressRequirement()"
        />
      </form>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        <button type="button" appButton="neutral" full class="max-md:hidden!" (click)="sheet().requestClose()">
          Cancelar
        </button>
        <button type="submit" form="driver-contact-form" appButton full data-contact-save [phase]="saving() ? 'busy' : 'idle'">
          Salvar
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class DriverContactSheet implements OnInit {
  readonly profile = input.required<DriverProfileData>();
  readonly subtitle = input<string | null>(null);
  readonly saved = output<DriverProfileData>();
  /** The answer of a save was lost: it may be stored or not, so the page reads the profile again. */
  readonly unsure = output<void>();
  readonly closed = output<void>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly profiles = inject(DriverProfileService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly fb = inject(FormBuilder);

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly saving = signal(false);
  protected readonly failed = signal<string | null>(null);

  protected readonly phoneMessages: Readonly<Record<string, string>> = {
    required: 'Informe o seu telefone.',
    phoneFormat: 'Telefone com DDD, 10 ou 11 números.',
  };
  protected readonly addressMessages = {
    cep: { required: 'Informe o CEP.', pattern: 'CEP inválido (00000-000).' },
    street: { required: 'Informe a rua.', maxlength: 'Use até 180 letras.' },
    district: { required: 'Informe o bairro.' },
    city: { required: 'Informe a cidade.' },
    uf: { required: 'Escolha o estado.' },
  };

  /** What the server's `AddressDto` takes. */
  protected readonly limits = { street: 180, complement: 120, district: 120 };

  /**
   * Same fields and limits as the company-side `AddressDto`. They are required only when the
   * driver has — or starts typing — an address: a registration still pending has none, and
   * the sheet must not force him to invent one just to fix a phone number.
   */
  protected readonly form = this.fb.nonNullable.group({
    phone: ['', [Validators.required, phoneFormatValidator]],
    address: this.fb.nonNullable.group({
      cep: ['', [Validators.pattern(/^\d{5}-?\d{3}$/)]],
      street: ['', [Validators.maxLength(this.limits.street)]],
      number: ['', [Validators.maxLength(20)]],
      complement: ['', [Validators.maxLength(this.limits.complement)]],
      district: ['', [Validators.maxLength(this.limits.district)]],
      city: ['', [Validators.maxLength(120)]],
      uf: [''],
    }),
  });

  /** `true` once any address field has text: from then on the address is all-or-nothing. */
  protected readonly addressStarted = signal(false);

  ngOnInit(): void {
    const { phone, address } = this.profile();
    this.form.reset({
      phone: formatPhoneDisplay(phone),
      address: {
        cep: maskCep(address?.cep ?? ''),
        street: address?.street ?? '',
        number: address?.number ?? '',
        complement: address?.complement ?? '',
        district: address?.district ?? '',
        city: address?.city ?? '',
        uf: address?.uf ?? '',
      },
    });
    this.refreshAddressRequirement();
  }

  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phone);
  }

  protected save(): void {
    if (this.saving()) return;
    this.refreshAddressRequirement();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.failed.set('Verifique os campos destacados e tente novamente.');
      return;
    }

    const raw = this.form.getRawValue();
    const payload: DriverProfileUpdate = { phone: phoneDigits(raw.phone) };
    if (this.addressStarted()) {
      const a = raw.address;
      payload.address = {
        street: a.street.trim(),
        number: a.number.trim() || null,
        complement: a.complement.trim() || null,
        district: a.district.trim(),
        cep: a.cep.trim(),
        city: a.city.trim(),
        uf: a.uf.toUpperCase(),
      };
    }

    this.saving.set(true);
    this.failed.set(null);
    clearServerErrors(this.form);
    this.profiles.update(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (profile) => {
        this.saving.set(false);
        this.saved.emit(profile);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (lostAnswer(err)) {
          this.apiErrors.claim(err);
          this.failed.set(LOST);
          this.unsure.emit();
          return;
        }
        const { formMessage } = this.apiErrors.handleForm(
          err,
          this.form,
          'Não foi possível salvar. Tente novamente.',
        );
        this.failed.set(formMessage);
      },
    });
  }

  /**
   * All-or-nothing, like the company's own address rule: an address with a street but no
   * city is refused by the server, so the form says so before the round trip. With every
   * field empty the address is simply not sent.
   */
  protected refreshAddressRequirement(): void {
    const group = this.form.controls.address;
    const started = Object.values(group.getRawValue()).some((v) => v.trim() !== '');
    this.addressStarted.set(started);

    for (const key of ['cep', 'street', 'district', 'city', 'uf'] as const) {
      const control = group.controls[key];
      const had = control.hasValidator(Validators.required);
      if (started && !had) control.addValidators(Validators.required);
      if (!started && had) control.removeValidators(Validators.required);
      control.updateValueAndValidity({ emitEvent: false });
    }
  }
}
