import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Icon } from '../../../components/core/icon/icon';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { applyMaskedDocumentInput, maskCpf } from '../../../utils/document-mask';
import { initialOf } from '../invite-look/initial-of';
import { InviteLegal } from '../invite-look/invite-legal';
import { InvitePoints, VEHICLE_OWNER_POINTS } from '../invite-look/invite-points';
import { InviteShell } from '../invite-look/invite-shell';
import { OwnerJourneySteps } from '../owner-journey/owner-journey-steps';

/**
 * `/convite` de um proprietário de veículo (`validate.roleCode === 'VEHICLE_OWNER'`): a porta
 * da área dele, com a cena preta de `/convite/codigo` e da própria área. O aviso dos termos vem antes das duas entradas, uma vez só; os passos ficam no caminho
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
    ReactiveFormsModule,
    FormField,
    FieldControl,
    Icon,
    InviteLegal,
    InvitePoints,
    InviteShell,
    OwnerJourneySteps,
  ],
  templateUrl: './owner-invite-form.html',
  host: { class: 'dark block', 'data-owner-invite': '' },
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

  protected readonly points = VEHICLE_OWNER_POINTS;
  protected readonly inviterInitial = computed(() =>
    initialOf(this.inviterName() || this.companyName()),
  );

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.cpf(), maskCpf);
  }

  /** `submit` nativo: o formulário não tem `NgForm`, então não há `ngSubmit`. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitCpf.emit();
  }
}
