import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { holdDarkWhileAlive } from '../../../services/theme.service';
import { applyMaskedDocumentInput, maskCpf } from '../../../utils/document-mask';
import { OwnerJourneySteps } from '../owner-journey/owner-journey-steps';

/**
 * `/convite` de um proprietário de veículo (`validate.roleCode === 'VEHICLE_OWNER'`): a porta
 * da área dele, escura como `/convite/codigo` e a própria área, com o logo e a entrada em
 * cascata. O aviso dos termos vem antes das duas entradas, uma vez só; os passos ficam no caminho
 * do CPF, porque o Google pula os outros. Só apresenta: o Google, o CPF, o aceite e os erros continuam no
 * `InviteLanding`, que responde `INVITE_EMAIL_CODE_REQUIRED` levando ao `/convite/codigo`.
 *
 * As duas entradas aparecem para TODO proprietário: a locadora pode ter cadastrado só o CNPJ, e
 * só o servidor sabe disso. A tela não pode dar pista de qual das duas vai funcionar.
 */
@Component({
  selector: 'app-owner-invite-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgOptimizedImage,
    RouterLink,
    ReactiveFormsModule,
    AlertBanner,
    FormField,
    FieldControl,
    OwnerJourneySteps,
  ],
  templateUrl: './owner-invite-form.html',
  styleUrl: '../owner-journey/owner-journey.css',
  // Escuro sempre: `dark` no host troca os tokens só desta tela; o `<html>` segue junto.
  host: { class: 'dark block min-h-dvh bg-canvas text-fg antialiased', 'data-owner-invite': '' },
})
export class OwnerInviteForm {
  readonly companyName = input.required<string>();
  readonly inviterName = input('');
  /** O e-mail do convite: é ele que diz qual conta Google escolher. */
  readonly email = input('');
  readonly cpf = input.required<FormControl<string>>();
  readonly cpfMessages = input.required<Readonly<Record<string, string>>>();
  readonly submitting = input(false);
  /** A aba já está a caminho do Google. */
  readonly redirecting = input(false);
  readonly locked = input(false);
  readonly lockMinutes = input.required<number>();

  readonly google = output<void>();
  /** "Continuar": o `InviteLanding` valida o CPF e chama o aceite. */
  readonly submitCpf = output<void>();

  constructor() {
    holdDarkWhileAlive();
  }

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.cpf(), maskCpf);
  }

  /** `submit` nativo: o formulário não tem `NgForm`, então não há `ngSubmit`. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitCpf.emit();
  }
}
