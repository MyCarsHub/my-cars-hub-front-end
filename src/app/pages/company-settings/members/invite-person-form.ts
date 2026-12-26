import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { clearServerErrors, parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { inviteErrorCopy } from '../../../services/invite-errors';
import { InvitesService } from '../../../services/invites.service';
import type { CreateInviteResponse } from '../../../types/invite.types';
import type { GivenAccess } from '../../../types/staff-access-options.types';
import {
  applyMaskedDocumentInput,
  cpfShapeValidator,
  maskCpf,
  normalizeCpf,
} from '../../../utils/document-mask';
import { applyMaskedPhoneInput, phoneDigits } from '../../../utils/phone-mask';
import { cpfValidator } from '../../../utils/validators/cpf.validator';

/** Same pattern as the onboarding: DDD + number, masked or not. */
const PHONE_PATTERN = /^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$|^\d{10,11}$/;
const CREATE_FALLBACK = 'Não foi possível enviar o convite.';
const ALREADY_MEMBER = 'INVITE_ALREADY_MEMBER';

/**
 * Who is being invited to run the company: name, e-mail, CPF and phone, and the `POST /invites`.
 * One form for the manager and for a person of the team, who also takes the access put together
 * before (`access`). What the server refuses in a field is shown in that field.
 */
@Component({
  selector: 'app-invite-person-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AlertBanner, FormField, FieldControl],
  host: { class: 'block' },
  template: `
    <form
      id="invite-manager-form"
      [formGroup]="form"
      (ngSubmit)="submitted.emit()"
      novalidate
      class="space-y-4"
    >
      @if (createError(); as message) {
        <app-alert-banner variant="error" [message]="message" />
      }
      <app-form-field
        label="Nome completo"
        controlId="invite-name"
        [required]="true"
        [control]="form.controls.name"
        [messages]="messages().name"
      >
        <input
          appFieldControl
          formControlName="name"
          type="text"
          autocomplete="name"
          maxlength="180"
          [placeholder]="access() ? 'Nome da pessoa' : 'Nome de quem vai gerenciar'"
          [class]="inputClass"
        />
      </app-form-field>
      <app-form-field
        label="E-mail"
        controlId="invite-email"
        [required]="true"
        [control]="form.controls.email"
        [messages]="messages().email"
      >
        <input
          appFieldControl
          formControlName="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          spellcheck="false"
          maxlength="255"
          placeholder="pessoa@empresa.com.br"
          [class]="inputClass"
        />
      </app-form-field>
      <div [class]="team() ? 'grid grid-cols-2 items-start gap-2' : 'space-y-4'">
        <app-form-field
          class="min-w-0"
          label="CPF"
          controlId="invite-cpf"
          [required]="true"
          [control]="form.controls.cpf"
          [messages]="messages().cpf"
        >
          <input
            appFieldControl
            formControlName="cpf"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            maxlength="14"
            placeholder="000.000.000-00"
            (input)="onCpfInput($event)"
            [class]="inputClass + ' tabular-nums'"
          />
        </app-form-field>
        <app-form-field
          class="min-w-0"
          label="Telefone"
          controlId="invite-phone"
          [required]="true"
          [control]="form.controls.phone"
          [messages]="messages().phone"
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
            [class]="inputClass + ' tabular-nums'"
          />
        </app-form-field>
      </div>
    </form>
  `,
})
export class InvitePersonForm {
  private readonly fb = inject(FormBuilder);
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);

  /** The access of a person of the team. `null` = a manager, who has no permissions to choose. */
  readonly access = input<GivenAccess | null>(null);
  /**
   * Inside the new invite: CPF and phone side by side, and a refusal in the server's own words, which
   * say which cause it was. Without it the form is the one of today.
   */
  readonly team = input(false, { transform: booleanAttribute });

  /** Enter or the submit button. Who uses the form decides whether it sends or shows a preview. */
  readonly submitted = output<void>();
  readonly created = output<CreateInviteResponse>();
  readonly failed = output<void>();

  readonly sending = signal(false);
  /** The e-mail the server says is already of someone with access to this company. */
  readonly alreadyMember = signal<string | null>(null);
  protected readonly createError = signal<string | null>(null);

  /** §4.2 control at 16px (`text-base`): below 16px iOS zooms the page on focus. */
  protected readonly inputClass =
    'w-full min-h-12 bg-canvas border border-edge-field dark:border-transparent rounded-xl px-4 ' +
    'text-base text-fg-body ' +
    'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400 ' +
    'focus:border-primary-400 disabled:opacity-60 disabled:cursor-not-allowed';

  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(180)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    // The control holds MASKED TEXT, so both validators read text.
    cpf: ['', [Validators.required, cpfShapeValidator(), cpfValidator()]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });
  private readonly typed = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly name = computed(() => (this.typed().name ?? '').trim());
  readonly email = computed(() => (this.typed().email ?? '').trim());

  protected readonly messages = computed(() => {
    const who = this.access() ? 'da pessoa' : 'do gerenciador';
    return {
      name: {
        required: this.access()
          ? 'Informe o nome da pessoa.'
          : 'Informe o nome de quem vai gerenciar.',
        maxlength: 'O nome deve ter no máximo 180 caracteres.',
      },
      email: {
        required: 'Informe o e-mail de quem você quer convidar.',
        email: 'Informe um e-mail válido.',
        maxlength: 'O e-mail deve ter no máximo 255 caracteres.',
      },
      cpf: {
        required: `Informe o CPF ${who}.`,
        cpfShape: 'CPF inválido. Use o formato 000.000.000-00.',
        cpfInvalid: 'CPF inválido.',
      },
      phone: {
        required: `Informe o telefone ${who}.`,
        pattern: 'Telefone inválido. Use DDD + número.',
      },
    };
  });

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cpf, maskCpf);
  }

  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phone);
  }

  /** Marks what is missing. `true` when it can be sent. */
  check(): boolean {
    clearServerErrors(this.form);
    this.createError.set(null);
    this.alreadyMember.set(null);
    // Mobile keyboards append a space after an address; trim BEFORE validating.
    const email = this.form.controls.email;
    const trimmed = email.value.trim();
    if (trimmed !== email.value) email.setValue(trimmed);
    if (this.form.invalid) this.form.markAllAsTouched();
    return this.form.valid;
  }

  send(): void {
    if (this.sending() || !this.check()) return;
    const raw = this.form.getRawValue();
    const access = this.access();
    this.sending.set(true);
    this.invites
      .create({
        email: raw.email,
        role: access ? 'STAFF' : 'MANAGER',
        name: raw.name.trim(),
        cpf: normalizeCpf(raw.cpf),
        phone: phoneDigits(raw.phone),
        ...access,
      })
      .subscribe({
        next: (invite) => {
          this.sending.set(false);
          this.form.reset();
          this.created.emit(invite);
        },
        error: (err: HttpErrorResponse) => {
          this.sending.set(false);
          this.createError.set(this.refusal(err, raw.email));
          this.failed.emit();
        },
      });
  }

  /** Invite statuses with their own copy go to the banner; 400 field errors go inline. */
  private refusal(err: HttpErrorResponse, email: string): string | null {
    const { code } = parseApiError(err);
    if (code === ALREADY_MEMBER) this.alreadyMember.set(email);
    const specific = this.team() ? null : inviteErrorCopy(err, 'manage');
    if (specific) {
      this.apiErrors.claim(err);
      return specific;
    }
    return this.apiErrors.handleForm(err, this.form, CREATE_FALLBACK).formMessage;
  }
}
