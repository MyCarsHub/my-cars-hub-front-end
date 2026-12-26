import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { inviteErrorCopy } from '../../../services/invite-errors';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { injectSameSession } from '../../../services/still-here';
import type { CreateInviteResponse } from '../../../types/invite.types';
import { InviteFailures, type InviteOpening } from './invite-failure';

const SEND_FALLBACK = 'Não foi possível enviar o convite agora.';

/** What the owner form hands to the sheet. */
export interface OwnerInvite {
  ownerId: string;
  name: string;
  email: string;
}

/**
 * The `POST /owners/{id}/access/invite`. Provided by the sheet and not by the form, which goes away
 * when the sheet opens again: the answer of a send always reaches the sheet, as in `InvitePersonDraft`.
 */
@Injectable()
export class OwnerInviteSend {
  private readonly access = inject(OwnerAccessService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sameSession = injectSameSession();
  private readonly failures = new InviteFailures();

  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  /** Once the opening is over, a toast tells the failure. */
  send(
    { ownerId, email }: OwnerInvite,
    answer: { opening?: InviteOpening; created(invite: CreateInviteResponse): void },
  ): void {
    if (this.sending()) return;
    this.error.set(null);
    this.sending.set(true);
    const same = this.sameSession();
    const toldElsewhere = this.failures.watch(answer.opening);
    this.access.inviteWithLink(ownerId, email, ownedErrors()).subscribe({
      next: (invite) => {
        this.sending.set(false);
        if (!this.destroyRef.destroyed && same()) answer.created(invite);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        if (toldElsewhere(err)) return;
        this.error.set(this.failures.lost(err) ?? this.refusal(err));
      },
    });
  }

  /**
   * 403 and 429 read the same for every invite. The owner's 404 / 409 carry their own cause (owner
   * gone, already active, e-mail already a member), so the server says it.
   */
  private refusal(err: HttpErrorResponse): string {
    this.apiErrors.claim(err);
    const shared = err.status === 403 || err.status === 429;
    return (
      (shared ? inviteErrorCopy(err, 'manage') : null) ??
      this.apiErrors.messageFor(err, SEND_FALLBACK)
    );
  }
}
