import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerStatementEmailService } from '../../../services/owner-statement-email.service';
import { OwnerStatementEmailOwner } from '../../../types/owner-statement-email.types';

/** O back recusa o mesmo período pedido há pouco (ou a empresa passou do teto por hora). */
export const STATEMENT_EMAIL_WAIT =
  'Já foi pedido há pouco. Aguarde alguns minutos e tente de novo.';
export const STATEMENT_EMAIL_SENT = 'Prestação de contas enviada por e-mail ao proprietário.';
export const STATEMENT_EMAIL_FAILED = 'O e-mail não saiu. Aguarde alguns minutos e tente de novo.';

/**
 * "Enviar por e-mail" / "Reenviar" do extrato de um período encerrado. Provido no componente do
 * extrato. O back não diz se o período já saiu antes: "Reenviar" vale para o que foi enviado
 * nesta tela; o envio automático e o de outra sessão contam no back (`attempts`), não aqui.
 */
@Injectable()
export class StatementEmail {
  private readonly service = inject(OwnerStatementEmailService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  /** `null` enquanto não leu ou se a leitura falhou (back sem a rota): a ação não aparece. */
  readonly owner = signal<OwnerStatementEmailOwner | null>(null);
  readonly sending = signal(false);
  private readonly sentKeys = signal<ReadonlySet<string>>(new Set());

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

  label(period: string): string {
    if (this.sending()) return 'Enviando…';
    return this.sentKeys().has(period) ? 'Reenviar por e-mail' : 'Enviar por e-mail';
  }

  send(ownerId: string, period: string): void {
    if (this.sending() || this.blocked()) return;
    this.sending.set(true);
    this.service
      .send(ownerId, period)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.sending.set(false);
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
          this.notifications.error(
            this.apiErrors.messageFor(err, 'Não foi possível enviar o e-mail. Tente de novo.'),
          );
        },
      });
  }
}
