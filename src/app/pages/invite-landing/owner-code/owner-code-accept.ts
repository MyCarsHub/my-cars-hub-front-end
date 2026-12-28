import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { InviteFlowService } from '../../../services/invite-flow.service';
import {
  attemptsLeftCopy,
  inviteAcceptProblemCopy,
  inviteAttemptsLeft,
  inviteFlowErrorCode,
  inviteStateView,
} from '../../../services/invite-flow-errors';
import { InviteOnboardingTokenStore } from '../../../services/invite-onboarding-token.store';
import { OwnerInviteCpfStore } from '../../../services/owner-invite-cpf.store';
import { SessionService } from '../../../services/session.service';
import { InviteLook } from '../invite-look/invite-look';
import { InvitePoints, VEHICLE_OWNER_POINTS } from '../invite-look/invite-points';
import { InviteShell } from '../invite-look/invite-shell';
import { InviteSituation } from '../invite-look/invite-situation';
import { OwnerJourneySteps } from '../owner-journey/owner-journey-steps';
import {
  applyMaskedDocumentInput,
  cpfShapeValidator,
  maskCpf,
  normalizeCpf,
} from '../../../utils/document-mask';
import { cpfValidator } from '../../../utils/validators/cpf.validator';
import { PENDING_INVITE_TOKEN_KEY } from '../../invites/invite-session';

/** Espera entre dois envios. O backend não diz quando o teto bate (resposta uniforme). */
export const OWNER_CODE_RESEND_SECONDS = 60;
const CODE_LENGTH = 6;
/** Só depois do código certo, com o e-mail já provado. A outra entrada, o Google, fica no `/convite`. */
const NO_CPF_COPY =
  'A locadora não cadastrou o seu CPF. Volte ao convite e entre com a conta Google deste e-mail.';

/** Só os dígitos, no máximo 6: colar "123 456" ou "123-456" vira "123456". */
export function sanitizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

type Phase = 'intro' | 'code' | 'gone';

/**
 * Aceite SEM Google do convite de PROPRIETÁRIO (`/convite/codigo`): o backend exige a prova de
 * que a pessoa controla o e-mail do convite. "Enviar código" manda 6 dígitos ao e-mail do
 * convite (nunca a um e-mail digitado); código + CPF abrem o onboarding, que é só o passo dos
 * termos para esse papel, e de lá a área `/proprietario`.
 *
 * O `/convite` chega aqui quando o aceite por CPF responde `INVITE_EMAIL_CODE_REQUIRED`, com o
 * CPF já digitado entregue por `OwnerInviteCpfStore` (só memória: nunca URL, storage ou
 * `history.state`).
 */
@Component({
  selector: 'app-owner-code-accept',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ReactiveFormsModule,
    AlertBanner,
    InviteLook,
    InvitePoints,
    InviteShell,
    InviteSituation,
    OwnerJourneySteps,
  ],
  templateUrl: './owner-code-accept.html',
  styleUrl: './owner-code-accept.css',
  host: { class: 'dark block' },
})
export class OwnerCodeAccept implements OnInit {
  private readonly flow = inject(InviteFlowService);
  private readonly session = inject(SessionService);
  private readonly onboardingToken = inject(InviteOnboardingTokenStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  private token = '';
  /** CPF que a pessoa já digitou no `/convite`; o store apaga ao entregar. */
  private readonly typedCpf = inject(OwnerInviteCpfStore).take();
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly points = VEHICLE_OWNER_POINTS;
  protected readonly boxes = [1, 2, 3, 4, 5, 6] as const;
  protected readonly phase = signal<Phase>('intro');
  protected readonly sending = signal(false);
  protected readonly verifying = signal(false);
  protected readonly cooldown = signal(0);
  protected readonly codeError = signal<string | null>(null);
  protected readonly cpfError = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly googleOnly = computed(() => this.problem() === NO_CPF_COPY);
  /** O código morreu (expirou ou passou do limite): só um novo resolve. */
  protected readonly needsNewCode = signal(false);
  protected readonly sentOnce = signal(false);

  protected readonly code = new FormControl('', { nonNullable: true });
  protected readonly cpf = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, cpfShapeValidator(), cpfValidator()],
  });

  protected readonly resendLabel = computed(() =>
    this.cooldown() > 0 ? `Reenviar em ${this.cooldown()}s` : 'Reenviar código',
  );

  ngOnInit(): void {
    this.token = (this.session.getItem(PENDING_INVITE_TOKEN_KEY) ?? '').trim();
    if (!this.token) {
      this.phase.set('gone');
      return;
    }
    if (this.typedCpf) this.cpf.setValue(maskCpf(this.typedCpf));
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  protected send(): void {
    if (this.sending() || this.cooldown() > 0) return;
    this.sending.set(true);
    this.problem.set(null);
    this.flow
      .startOwnerCode(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const firstCode = this.phase() !== 'code';
          this.sending.set(false);
          this.sentOnce.set(true);
          this.needsNewCode.set(false);
          this.codeError.set(null);
          this.code.setValue('');
          this.phase.set('code');
          // A tela troca inteira: o foco vai para o campo do código, não fica perdido no <body>.
          if (firstCode) {
            afterNextRender(() => this.codeInput()?.nativeElement.focus(), {
              injector: this.injector,
            });
          }
          this.startCooldown();
        },
        error: (err: unknown) => {
          this.sending.set(false);
          this.problem.set(inviteAcceptProblemCopy(err, 'a locadora'));
        },
      });
  }

  protected onCodeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const clean = sanitizeCode(input.value);
    if (input.value !== clean) input.value = clean;
    this.code.setValue(clean, { emitEvent: false });
    this.codeError.set(null);
  }

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.cpf, maskCpf);
    this.cpfError.set(null);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.verify();
  }

  protected verify(): void {
    if (this.verifying() || this.needsNewCode()) return;
    const code = sanitizeCode(this.code.value);
    if (code.length !== CODE_LENGTH) {
      this.codeError.set('Digite os 6 números do código.');
      return;
    }
    if (this.cpf.invalid) {
      this.cpfError.set('Confira os 11 números do seu CPF.');
      return;
    }
    this.verifying.set(true);
    this.problem.set(null);
    this.flow
      .verifyOwnerCode(this.token, code, normalizeCpf(this.cpf.value))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.verifying.set(false);
          // O mesmo encaixe do aceite por CPF: a credencial só abre o onboarding (termos).
          this.onboardingToken.set(response.onboardingToken);
          this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
          void this.router.navigate(['/convite/cadastro'], { replaceUrl: true });
        },
        error: (err: unknown) => {
          this.verifying.set(false);
          this.fail(err);
        },
      });
  }

  private fail(err: unknown): void {
    const left = inviteAttemptsLeft(err);
    switch (inviteFlowErrorCode(err)) {
      case 'INVITE_CODE_INVALID':
        if (left !== null && left > 0) {
          this.codeError.set(`Código incorreto. ${attemptsLeftCopy(left)}`);
          return;
        }
        // 0: expirou ou passou do limite. Sem número: o convite não está mais pendente.
        if (left === 0) {
          this.needsNewCode.set(true);
          this.code.setValue('');
          this.codeError.set('Este código não vale mais. Peça um novo código.');
          return;
        }
        this.end();
        return;
      case 'INVITE_CPF_MISMATCH':
        this.cpfError.set(
          'Este CPF não confere com o convite.' + (left ? ` ${attemptsLeftCopy(left)}` : ''),
        );
        return;
      case 'INVITE_CPF_INVALID':
        this.cpfError.set('Esse CPF não confere. Confira os números no seu documento.');
        return;
      case 'INVITE_CPF_NOT_ON_FILE':
        this.problem.set(NO_CPF_COPY);
        return;
      case 'INVITE_LOCKED':
        this.problem.set('Muitas tentativas com CPF errado. Tente de novo mais tarde.');
        return;
      default:
        if (inviteStateView(err)) {
          this.end();
          return;
        }
        this.problem.set(inviteAcceptProblemCopy(err, 'a locadora'));
    }
  }

  /** O convite acabou: sai da aba também, senão o próximo login com o Google voltaria para ele. */
  private end(): void {
    this.session.removeItem(PENDING_INVITE_TOKEN_KEY);
    this.phase.set('gone');
  }

  private startCooldown(): void {
    this.stopTimer();
    this.cooldown.set(OWNER_CODE_RESEND_SECONDS);
    this.timer = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0) this.stopTimer();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
