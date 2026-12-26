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

/** The opening of the sheet that sent an invite. The sheet can close, and open again, before the answer. */
export interface InviteOpening {
  /** The person invited: their name, or the e-mail. */
  readonly who: string;
  /** It is still the one on screen. */
  current(): boolean;
  /** A later one is on screen. */
  replaced(): boolean;
}

/**
 * How an invite of any role tells that it failed, in one message: in its form while the form is on
 * screen, in a toast after that. The requests use `ownedErrors()`, or the general toast would speak
 * too. Create it in an injection context.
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

  /**
   * Take one when sending. Called with the failure, it answers `true` when the opening that sent the
   * invite is over and there is nothing left to say. Without `opening`, the page is the opening.
   */
  watch(opening?: InviteOpening): (err: HttpErrorResponse) => boolean {
    const same = this.sameSession();
    return (err) => {
      if (!this.destroyRef.destroyed && (opening?.current() ?? true)) return false;
      // An expired or read-only session has its own message, and another company did not send this.
      const told = parseApiError(err).code === IMPERSONATION_ERROR_CODES.readOnly;
      if (err.status === 401 || told || !same()) {
        this.apiErrors.claim(err);
        return true;
      }
      const words = this.lost(err) ?? this.apiErrors.messageFor(err, INVITE_REFUSED);
      // With another invite on screen, the person has to know which one failed.
      this.notifications.error(
        opening?.replaced() ? `Convite para ${opening.who}: ${words}` : words,
      );
      return true;
    };
  }
}
