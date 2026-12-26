import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ResultSheet, ResultStep } from '../../../components/core/result-sheet/result-sheet';
import { InviteShare } from '../../../components/invite-share/invite-share';
import { INVITE_TTL_LABEL, type ListedInviteRole } from '../../../types/invite.types';
import { formatPersonName } from '../../../utils/display-format';

/** How long the check stays on "Copiar o link" (board `LuxoConvite`). */
const COPIED_MS = 1500;

const SEES: Record<ListedInviteRole, ResultStep> = {
  MANAGER: { icon: 'briefcase', title: 'Cuida da operação', detail: 'Veículos, aluguéis, motoristas, multas e vistorias' },
  STAFF: { icon: 'shield', title: 'Entra na equipe', detail: 'Com as permissões que você escolheu' },
  DRIVER: { icon: 'car', title: 'Vê só os próprios aluguéis', detail: 'E faz as vistorias do carro dele' },
  VEHICLE_OWNER: { icon: 'car', title: 'Vê só os carros dele', detail: 'E os repasses e as multas desses carros' },
};

/**
 * "Convite enviado" in the new look (board `LuxoConvite`): whose it is, what happens now and the link
 * to copy. The link itself, WhatsApp and "Compartilhar" are the shared block (board `ConviteFone`).
 *
 * The link is a credential: it lives in the input only, and goes away with this component.
 */
@Component({
  selector: 'app-invite-sent-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InviteShare, ResultSheet],
  template: `
    <app-result-sheet
      kind="success"
      data-invite-sent
      lead="Convite enviado"
      [title]="'para ' + (firstName() || email())"
      [person]="name() || email()"
      stepsTitle="O que acontece agora"
      [steps]="steps()"
      actionLabel="Copiar o link"
      secondaryLabel="Convidar outra pessoa"
      [done]="copied()"
      (action)="copy()"
      (secondary)="inviteAnother()"
      (closed)="left()"
    >
      <app-invite-share [link]="link()" [companyName]="companyName()" [inScene]="true" />
    </app-result-sheet>
  `,
})
export class InviteSentScene {
  private readonly share = viewChild.required(InviteShare);
  private readonly sheet = viewChild.required(ResultSheet);

  readonly email = input.required<string>();
  readonly link = input.required<string>();
  readonly role = input.required<ListedInviteRole>();
  /** The name the server answered with; an older backend does not send it. */
  readonly name = input('');
  readonly companyName = input<string | null>(null);
  /** What this person will see, when it was chosen in the invite instead of given by the role. */
  readonly sees = input<ResultStep | null>(null);

  readonly another = output<void>();
  readonly closed = output<void>();

  protected readonly copied = signal(false);
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly firstName = computed(() => formatPersonName(this.name()).split(' ')[0]);
  protected readonly steps = computed<readonly ResultStep[]>(() => [
    { icon: 'mail', title: 'Recebe o link agora', detail: `Em ${this.email()}, vale por ${INVITE_TTL_LABEL}` },
    { icon: 'user', title: 'Entra com a conta Google', detail: 'Não precisa criar senha' },
    this.sees() ?? SEES[this.role()],
  ]);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected async copy(): Promise<void> {
    if (!(await this.share().copy())) return;
    this.copied.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.copied.set(false), COPIED_MS);
  }

  protected inviteAnother(): void {
    this.again = true;
    this.sheet().requestClose();
  }

  protected left(): void {
    if (this.again) this.another.emit();
    else this.closed.emit();
  }
}
