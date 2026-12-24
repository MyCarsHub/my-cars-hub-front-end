import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CHIP_TONE, PersonRow, validityTextTone } from './members.model';
import { MembersIcon } from './members-icon';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';

const CHIP =
  'whitespace-nowrap inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium';

/** One line of the unified list on phones and tablets (< lg): a member or an invite. */
@Component({
  selector: 'app-person-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PersonNamePipe, DatePipe, MembersIcon],
  host: { class: 'block' },
  template: `
    <article
      class="rounded-xl border border-edge bg-surface p-4 space-y-3 next:border-0 next:rounded-none next:bg-transparent next:px-card next:py-3"
      [attr.data-member-row]="row().member ? '' : null"
      [attr.data-invite-row]="row().invite ? '' : null"
      [attr.aria-busy]="busy() ? 'true' : null"
    >
      <div class="flex items-start gap-3">
        <div
          class="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-sm font-semibold"
          [class]="
            row().invite
              ? 'bg-surface border-2 border-dashed border-edge-strong text-fg-subtle'
              : 'bg-surface-strong text-fg-soft'
          "
          aria-hidden="true"
        >
          {{ row().initial }}
        </div>
        <div class="flex-1 min-w-0">
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
            <span class="break-words min-w-0">{{ row().name | personName }}</span>
            <span data-status-chip [class]="chip + ' ' + tone[row().statusChip.tone]">{{
              row().statusChip.label
            }}</span>
            @if (row().isSelf) {
              <span data-self-chip [class]="chip + ' ' + tone.neutral">Você</span>
            }
            @if (row().invite?.delivery; as delivery) {
              <span data-delivery-chip [class]="chip + ' ' + tone[delivery.tone]">
                <app-members-icon
                  [name]="delivery.icon === 'x' ? 'xCircle' : delivery.icon"
                  [size]="12"
                />{{ delivery.label }}
              </span>
            }
          </p>
          @if (row().invite?.subtitle || row().member) {
            <p data-email class="text-xs text-fg-subtle break-all mt-1">{{ row().email }}</p>
          }
          <p data-role-line class="text-sm text-fg-muted mt-1">
            {{ row().roleLabel }} ·
            {{ row().invite ? 'enviado' : 'desde' }}
            <span class="tabular-nums">{{ row().date | date: 'dd/MM/yyyy' }}</span>
          </p>
        </div>
        @if (row().member?.canRemove) {
          <button
            type="button"
            data-member-actions
            [disabled]="busy()"
            [attr.aria-label]="'Ações para ' + (row().name | personName)"
            aria-haspopup="dialog"
            (click)="actions.emit(row())"
            class="w-11 h-11 -mt-2 -mr-2 inline-flex items-center justify-center rounded-lg text-fg-subtle
                   hover:bg-surface-sunken focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                   focus-visible:ring-offset-2 disabled:opacity-60"
          >
            <app-members-icon name="kebab" [size]="18" />
          </button>
        }
        @if (row().invite?.canAct) {
          <button
            type="button"
            data-invite-actions
            [disabled]="busy()"
            [attr.aria-label]="'Ações do convite de ' + (row().name | personName)"
            aria-haspopup="dialog"
            (click)="actions.emit(row())"
            class="w-11 h-11 -mt-2 -mr-2 inline-flex items-center justify-center rounded-lg text-fg-subtle
                   hover:bg-surface-sunken focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                   focus-visible:ring-offset-2 disabled:opacity-60"
          >
            <app-members-icon name="kebab" [size]="18" />
          </button>
        }
      </div>
      @if (row().invite; as invite) {
        <p class="text-sm">
          <span data-validity class="font-mono" [class]="validityTone[invite.validity.tone]">{{
            invite.validity.label
          }}</span>
        </p>
        @if (invite.deliveryFailed) {
          <p class="text-xs text-rose-700 dark:text-rose-300 break-words">
            O e-mail não chegou a {{ invite.email }}. Confira o endereço ou reenvie.
          </p>
        }
        @if (busy()) {
          <p role="status" class="text-xs text-fg-subtle">Atualizando o convite…</p>
        } @else if (invite.canAct && (invite.deliveryFailed || invite.expired)) {
          <button
            type="button"
            data-inline-resend
            (click)="resend.emit(invite)"
            class="min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2
                   border border-edge bg-surface text-fg-soft hover:bg-surface-muted w-full sm:w-auto
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            <app-members-icon name="resend" [size]="16" />Reenviar convite
          </button>
        } @else if (invite.lockedReason) {
          <p class="text-xs text-fg-subtle">{{ invite.lockedReason }}</p>
        }
      } @else if (row().member; as member) {
        @if (busy()) {
          <p role="status" class="text-xs text-fg-subtle">
            {{ member.isSelf ? 'Saindo…' : 'Removendo…' }}
          </p>
        } @else if (member.lockedReason) {
          <p class="text-xs text-fg-subtle">{{ member.lockedReason }}</p>
        }
      }
    </article>
  `,
})
export class PersonCard {
  readonly row = input.required<PersonRow>();
  readonly busy = input(false);
  readonly actions = output<PersonRow>();
  readonly resend = output<NonNullable<PersonRow['invite']>>();

  protected readonly chip = CHIP;
  protected readonly tone = CHIP_TONE;
  protected readonly validityTone = validityTextTone;
}
