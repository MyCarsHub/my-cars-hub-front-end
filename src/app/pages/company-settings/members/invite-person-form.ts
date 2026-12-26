import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import type { GivenAccess } from '../../../types/staff-access-options.types';
import { applyMaskedDocumentInput, maskCpf } from '../../../utils/document-mask';
import { applyMaskedPhoneInput } from '../../../utils/phone-mask';
import { InvitePersonDraft } from './invite-person-draft';

/**
 * Who is being invited to run the company: name, e-mail, CPF and phone. One form for the manager and
 * for a person of the team, who also takes the access put together before (`access`). What the server
 * refuses in a field is shown in that field. What is typed and the send live in the
 * `InvitePersonDraft` of the sheet, which stays when this form goes.
 */
@Component({
  selector: 'app-invite-person-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AlertBanner, BannerInView, FormField, FieldControl],
  host: { class: 'block' },
  template: `
    <form
      id="invite-manager-form"
      [formGroup]="form"
      (ngSubmit)="submitted.emit()"
      novalidate
      class="space-y-4"
    >
      @if (draft.error(); as message) {
        <app-alert-banner appInView variant="error" [message]="message" />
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
  protected readonly draft = inject(InvitePersonDraft);
  protected readonly form = this.draft.form;

  /** The access of a person of the team. `null` = a manager, who has no permissions to choose. */
  readonly access = input<GivenAccess | null>(null);
  /** Inside the new invite: CPF and phone side by side. Without it the form is the one of today. */
  readonly team = input(false, { transform: booleanAttribute });

  /** Enter or the submit button. Who uses the form decides whether it sends or shows a preview. */
  readonly submitted = output<void>();

  /** §4.2 control at 16px (`text-base`): below 16px iOS zooms the page on focus. */
  protected readonly inputClass =
    'w-full min-h-12 bg-canvas border border-edge-field dark:border-transparent rounded-xl px-4 ' +
    'text-base text-fg-body ' +
    'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400 ' +
    'focus:border-primary-400 disabled:opacity-60 disabled:cursor-not-allowed';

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
}
