import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Icon } from '../../../components/core/icon/icon';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { TEAM_ROLE } from '../../../services/route-access';
import { applyMaskedDocumentInput, maskCpf } from '../../../utils/document-mask';
import { initialOf } from '../invite-look/initial-of';
import { InviteLegal } from '../invite-look/invite-legal';
import { InvitePoints, MANAGER_POINTS } from '../invite-look/invite-points';
import { InviteShell } from '../invite-look/invite-shell';

/**
 * `/convite` of a manager, a driver or a person of the team: who invited, which access, what it
 * opens, and one button. `mode` is how the person proves the invite is theirs: the CPF (new
 * account) or the Google account of the invited e-mail (existing account). Presentation only: the
 * token, the calls and the errors stay in `InviteLanding`.
 */
@Component({
  selector: 'app-invite-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    FormField,
    FieldControl,
    Icon,
    InviteLegal,
    InvitePoints,
    InviteShell,
  ],
  templateUrl: './invite-welcome.html',
  host: { class: 'block' },
})
export class InviteWelcome {
  readonly mode = input.required<'cpf' | 'google'>();
  /** May be missing on an older backend: the page then says the access by its name only. */
  readonly roleCode = input('');
  readonly roleLabel = input('');
  readonly companyName = input.required<string>();
  readonly inviterName = input('');
  readonly email = input('');
  readonly cpf = input.required<FormControl<string>>();
  readonly cpfMessages = input.required<Readonly<Record<string, string>>>();
  readonly submitting = input(false);
  readonly redirecting = input(false);
  readonly locked = input(false);
  readonly lockMinutes = input.required<number>();

  readonly acceptWithGoogle = output<void>();
  readonly submitCpf = output<void>();

  protected readonly managerPoints = MANAGER_POINTS;
  protected readonly team = computed(() => this.roleCode() === TEAM_ROLE);
  protected readonly manager = computed(() => this.roleCode() === 'MANAGER');
  protected readonly driver = computed(() => this.roleCode() === 'DRIVER');
  protected readonly tone = computed(() => (this.driver() ? 'blue' : 'light'));
  protected readonly car = computed(() => (this.driver() ? 'front' : 'side'));
  protected readonly title = computed(() => `${this.companyName()} convidou você`);
  protected readonly lead = computed(() =>
    this.team() ? `Seu acesso é ${this.roleLabel()}.` : `Você entra como ${this.roleLabel()}.`,
  );
  protected readonly inviterInitial = computed(() => initialOf(this.inviterName()));
  protected readonly cpfHint = computed(() => {
    const why = 'Usamos o CPF para garantir que o convite é seu.';
    // The team signs in with Google from the second visit on: the CPF only opens the door once.
    return this.team() ? why : `${why} Não precisa de conta Google.`;
  });

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.cpf(), maskCpf);
  }

  /** Native `submit`: this form has no `NgForm`, so there is no `ngSubmit` to listen to. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitCpf.emit();
  }
}
