import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { PageCard } from '../../../components/core/page-card/page-card';
import { InviteShare } from '../../../components/invite-share/invite-share';
import { DRIVER_INVITE_FROM_MEMBERS_HINT } from '../../../services/driver-invite-outcome';
import { UiNext } from '../../../services/ui-next.service';

/** The invite that went out with the registration, with the link still in hand. */
export interface SentDriverInvite {
  driverId: string;
  email: string;
  detail: string;
  link: string;
  companyName: string | null;
}

/** The driver saved whose invite was refused. */
export interface RefusedDriverInvite {
  driverId: string;
  message: string;
  inviteId: string | null;
}

/**
 * What takes the place of the form after the registration: the invite link to copy or send
 * (`sent`), or the refused invite with its next step (`refused`). The link lives only in the
 * input: whoever renders this drops it.
 */
@Component({
  selector: 'app-driver-invite-panels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, InviteShare, NgTemplateOutlet, PageCard],
  host: { class: 'block' },
  template: `
    @if (sent(); as sent) {
      <!-- Driver saved AND invite sent: stay here so the link can be copied / sent before leaving. -->
      <section class="space-y-4" data-testid="invite-sent">
        <app-alert-banner variant="success">
          <p class="font-semibold">Motorista cadastrado e convite enviado</p>
          <p class="text-xs mt-0.5 leading-relaxed break-words next:text-sm">
            {{ sent.detail }} Se preferir, mande o link você mesmo.
          </p>
        </app-alert-banner>
        <ng-template #share><app-invite-share [link]="sent.link" [companyName]="sent.companyName" /></ng-template>
        @if (next()) {
          <!-- No card title: the field's own label already says "Link do convite". -->
          <div class="rounded-card bg-surface p-card"><ng-container [ngTemplateOutlet]="share" /></div>
        } @else {
          <app-page-card title="Link do convite">
            <div class="p-4 sm:p-6"><ng-container [ngTemplateOutlet]="share" /></div>
          </app-page-card>
        }
        <div class="flex sm:justify-end">
          <button type="button" data-testid="invite-sent-done" (click)="done.emit()" [class]="primary">
            Concluir
          </button>
        </div>
      </section>
    } @else if (refused(); as result) {
      <!-- The driver IS saved; only the invite was refused. Stay here: this screen has the action. -->
      <section class="space-y-4" data-testid="invite-result">
        <app-alert-banner variant="warning" [message]="result.message" />
        @if (resendError(); as resendFailure) {
          <app-alert-banner variant="error" [message]="resendFailure" />
        }
        @if (!result.inviteId) {
          <p class="text-sm text-fg-muted" data-testid="invite-from-members">{{ membersHint }}</p>
        }
        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
          <button
            type="button"
            (click)="openDriver.emit()"
            class="w-full sm:w-auto min-h-12 px-5 py-3 rounded-xl text-base font-medium text-fg-soft
                   bg-surface border border-edge hover:bg-surface-muted next:rounded-button next:border-0"
          >
            Ver motorista
          </button>
          @if (result.inviteId) {
            <button
              type="button"
              data-testid="resend-invite"
              (click)="resend.emit()"
              [disabled]="resending()"
              [class]="primary + ' disabled:opacity-60 disabled:cursor-not-allowed'"
            >
              {{ resending() ? 'Reenviando…' : 'Reenviar convite' }}
            </button>
          }
        </div>
      </section>
    }
  `,
})
export class DriverInvitePanels {
  readonly sent = input<SentDriverInvite | null>(null);
  readonly refused = input<RefusedDriverInvite | null>(null);
  readonly resending = input(false);
  readonly resendError = input<string | null>(null);

  readonly done = output<void>();
  readonly openDriver = output<void>();
  readonly resend = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly membersHint = DRIVER_INVITE_FROM_MEMBERS_HINT;
  protected readonly primary =
    'w-full sm:w-auto min-h-12 px-5 py-3 rounded-xl text-base font-semibold bg-primary-500 text-white ' +
    'hover:bg-primary-600 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ' +
    'focus-visible:ring-offset-2 next:rounded-button next:shadow-none';
}
