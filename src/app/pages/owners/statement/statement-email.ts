import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { isAnswerLost } from '../../../services/record-write';
import { UiNext } from '../../../services/ui-next.service';
import {
  OwnerStatementEmailOwner,
  StatementEmailSend,
} from '../../../types/owner-statement-email.types';
import { dayTime } from '../../../utils/payout-periods';

/** O back recusa o mesmo período pedido há pouco (ou a empresa passou do teto por hora). */
export const STATEMENT_EMAIL_WAIT =
  'Já foi pedido há pouco. Aguarde alguns minutos e tente de novo.';
export const STATEMENT_EMAIL_SENT = 'Prestação de contas enviada por e-mail ao proprietário.';
export const STATEMENT_EMAIL_FAILED = 'O e-mail não saiu. Aguarde alguns minutos e tente de novo.';
/** A resposta se perdeu: ninguém sabe se saiu, então a tela não diz que não saiu. */
export const STATEMENT_EMAIL_UNKNOWN =
  'O e-mail pode ter chegado. Confirme com o proprietário antes de reenviar.';

/**
 * "Enviar por e-mail" / "Reenviar" do extrato de um período encerrado. Provido no componente do
 * extrato. A situação do período vem do back (`GET .../statement-email`): o envio automático e
 * o de outra sessão também viram "Reenviar" e "Último envio". Sem a rota, vale o desta tela.
 * Envio sem confirmação (`UNKNOWN`, ou a resposta desta tela perdida): reenviar pede confirmação.
 */
@Injectable()
export class StatementEmail {
  private readonly service = inject(OwnerStatementEmailService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly next = inject(UiNext).on;

  /** `null` enquanto não leu ou se a leitura falhou (back sem a rota): a ação não aparece. */
  readonly owner = signal<OwnerStatementEmailOwner | null>(null);
  readonly sending = signal(false);
  private readonly sentKeys = signal<ReadonlySet<string>>(new Set());
  /** O que o back disse de cada período (consulta ou envio). */
  private readonly sends = signal<ReadonlyMap<string, StatementEmailSend>>(new Map());
  /** O período cujo reenvio espera o "sim" de quem pediu. */
  readonly confirming = signal<string | null>(null);

  /** Por que não dá para enviar, ou `null` quando dá. */
  readonly blocked = computed(() => {
    const o = this.owner();
    if (!o) return null;
    if (!o.hasEmail) return 'Sem e-mail no cadastro do proprietário';
    if (o.optedOut) return 'O proprietário pediu para não receber';
    return null;
  });

  load(ownerId: string): void {
    this.service
      .owner(ownerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (o) => this.owner.set(o),
        error: () => this.owner.set(null),
      });
  }

  /** Lê a situação do período; falha (rota ainda não publicada) não aparece para ninguém. */
  loadStatus(ownerId: string, period: string): void {
    this.service
      .status(ownerId, period)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => this.remember(period, r),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  label(period: string): string {
    if (this.sending()) return 'Enviando…';
    const sent = this.sentKeys().has(period) || !!this.sends().get(period)?.sentAt;
    return sent || this.unsure(period) ? 'Reenviar por e-mail' : 'Enviar por e-mail';
  }

  /** O último envio ficou sem confirmação: pode ter chegado. */
  unsure(period: string): boolean {
    return this.sends().get(period)?.status === 'UNKNOWN';
  }

  /** "Último envio 08/12 · 14:32", ou `null` quando o período nunca saiu. */
  lastSent(period: string): string | null {
    const at = this.sends().get(period)?.sentAt;
    return at ? `Último envio ${dayTime(at, this.next() ? ', ' : undefined)}` : null;
  }

  private remember(period: string, r: StatementEmailSend): void {
    const prev = this.sends().get(period);
    // Reenvio que falhou não apaga o envio que já saiu nem a dúvida sobre o que pode ter chegado.
    const merged: StatementEmailSend = {
      ...r,
      sentAt: r.sentAt ?? prev?.sentAt ?? null,
      status: r.status === 'FAILED' && prev?.status === 'UNKNOWN' ? 'UNKNOWN' : r.status,
    };
    this.sends.update((m) => new Map(m).set(period, merged));
  }

  private warnUnsure(period: string, r: StatementEmailSend): void {
    this.remember(period, r);
    this.notifications.warning(STATEMENT_EMAIL_UNKNOWN);
  }

  /** O toque no menu: envia, ou pergunta antes quando o último envio pode ter chegado. */
  request(ownerId: string, period: string): void {
    if (this.sending() || this.blocked()) return;
    if (this.unsure(period)) this.confirming.set(period);
    else this.send(ownerId, period);
  }

  confirmResend(ownerId: string): void {
    const period = this.confirming();
    this.confirming.set(null);
    if (period) this.send(ownerId, period);
  }

  private send(ownerId: string, period: string): void {
    if (this.sending() || this.blocked()) return;
    this.sending.set(true);
    this.service
      .send(ownerId, period)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.sending.set(false);
          if (r.status === 'UNKNOWN') {
            this.warnUnsure(period, r);
            return;
          }
          this.remember(period, r);
          if (r.status === 'SENT') {
            this.sentKeys.update((keys) => new Set([...keys, period]));
            this.notifications.success(STATEMENT_EMAIL_SENT);
          } else {
            this.notifications.error(STATEMENT_EMAIL_FAILED);
          }
        },
        error: (err: unknown) => {
          this.sending.set(false);
          if (err instanceof HttpErrorResponse && err.status === 429) {
            this.apiErrors.claim(err);
            this.notifications.warning(STATEMENT_EMAIL_WAIT);
            return;
          }
          if (isAnswerLost(err)) {
            const attempts = this.sends().get(period)?.attempts ?? 0;
            this.warnUnsure(period, { period, status: 'UNKNOWN', sentAt: null, attempts });
            return;
          }
          this.notifications.error(
            this.apiErrors.messageFor(err, 'Não foi possível enviar o e-mail. Tente de novo.'),
          );
        },
      });
  }
}
