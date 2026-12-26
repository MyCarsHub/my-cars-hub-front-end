import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject } from '@angular/core';

import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { IMPERSONATION_ERROR_CODES } from '../../../services/impersonation.context';
import { InvitesService } from '../../../services/invites.service';
import { NotificationService } from '../../../services/notification.service';
import { isAnswerLost } from '../../../services/record-write';
import { injectSameSession } from '../../../services/still-here';

export const INVITE_REFUSED = 'Não foi possível enviar o convite.';
/** Without an answer nobody knows: saying it was not sent would make the person send twice. */
export const INVITE_UNKNOWN =
  'Não recebemos a resposta do servidor. O convite pode ter sido enviado. ' +
  'Confira a lista de Membros antes de repetir.';

export const inviteSentTo = (who: string): string => `Convite enviado para «${who}».`;

/** Where an invite was sent from. The person can go elsewhere before the answer. */
export interface InviteOpening {
  /** The person invited: their name, or the e-mail. */
  readonly who: string;
  /** The screen that sent it, and that shows its message, is on screen, in the same opening. */
  current(): boolean;
  /** Another screen of the sheet is there instead. */
  replaced(): boolean;
}

/** Each answers `true` when the caller has nothing left to say. */
export interface InviteWatch {
  sent(): boolean;
  failed(err: HttpErrorResponse): boolean;
}

/**
 * How the answer of an invite of any role is told, in one message: where it was sent from while that
 * is on screen, in a toast after that. The requests use `ownedErrors()`, or the general toast would
 * speak too. Create it in an injection context.
 */
export class InviteFailures {
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sameSession = injectSameSession();

  /** The words of a lost answer, and the list read again. `null` when the server did answer. */
  lost(err: HttpErrorResponse): string | null {
    if (!isAnswerLost(err)) return null;
    this.apiErrors.claim(err);
    // The new row, when there is one, is what tells the person that it went.
    this.invites.list(ownedErrors()).subscribe({ error: () => undefined });
    return INVITE_UNKNOWN;
  }

  /** Take one when sending. */
  watch(opening: InviteOpening): InviteWatch {
    const same = this.sameSession();
    return {
      sent: () => {
        // Another company did not send this invite.
        if (!same()) return true;
        // The sheet, while it exists, tells it and reads the list again.
        if (!this.destroyRef.destroyed) return false;
        this.notifications.success(inviteSentTo(opening.who));
        return true;
      },
      failed: (err) => {
        if (!this.destroyRef.destroyed && opening.current()) return false;
        // An expired or read-only session has its own message.
        const told = parseApiError(err).code === IMPERSONATION_ERROR_CODES.readOnly;
        if (err.status === 401 || told || !same()) {
          this.apiErrors.claim(err);
          return true;
        }
        const words = this.lost(err) ?? this.apiErrors.messageFor(err, INVITE_REFUSED);
        // With another invite on screen, the person has to know which one failed.
        this.notifications.error(
          opening.replaced() ? `Convite para ${opening.who}: ${words}` : words,
        );
        return true;
      },
    };
  }
}
