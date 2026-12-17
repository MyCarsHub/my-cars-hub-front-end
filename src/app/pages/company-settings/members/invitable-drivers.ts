import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { InvitableDriver } from '../../../types/invite.types';
import { CHIP_TONE } from './members.model';
import { MembersIcon } from './members-icon';

const CHIP =
  'whitespace-nowrap inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium';

/**
 * The Motorista step of "Convidar pessoa": the drivers the server says can be invited now,
 * each with Convidar (or Reenviar convite when the last one expired), or Editar cadastro when
 * the registration has no e-mail. Presentational: `app-invite-sheet` owns the calls.
 */
@Component({
  selector: 'app-invitable-drivers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AlertBanner, MembersIcon],
  template: `
    <div class="space-y-3 pt-1" data-invitable-drivers>
      @if (createError(); as message) {
        <app-alert-banner variant="error" [message]="message" />
      }
      @if (loading()) {
        <p class="text-sm text-fg-muted" data-invitable-loading role="status">
          Carregando motoristas…
        </p>
      } @else if (error(); as message) {
        <app-alert-banner variant="error" [message]="message" />
      } @else if (drivers().length === 0) {
        <div
          data-invitable-empty
          role="status"
          class="rounded-xl border p-3 text-sm flex items-start gap-2 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-200"
        >
          <span class="shrink-0 mt-0.5 text-blue-600 dark:text-blue-300"
            ><app-members-icon name="info" [size]="18"
          /></span>
          <div class="flex-1 min-w-0 break-words">
            <p class="font-semibold">Nenhum motorista para convidar.</p>
            <p class="text-xs mt-0.5 leading-relaxed">
              Todos os motoristas cadastrados já têm acesso ou um convite em aberto. Para um
              motorista novo, cadastre-o: o convite sai quando você salvar.
            </p>
          </div>
        </div>
      } @else {
        <p class="text-xs text-fg-muted leading-relaxed" data-invitable-hint>
          Motoristas cadastrados sem acesso ao aplicativo e sem convite em aberto. Para convidar, o
          cadastro precisa ter e-mail.
        </p>
        <ul class="space-y-2" aria-label="Motoristas para convidar">
          @for (d of drivers(); track d.id) {
            <li
              [attr.data-invitable-driver]="d.id"
              class="rounded-xl border border-edge bg-surface p-3 flex items-center gap-3"
            >
              <div class="flex-1 min-w-0" [class.opacity-60]="!d.email">
                <p class="text-sm font-semibold text-fg break-words">{{ d.name }}</p>
                @if (d.email) {
                  <p class="text-xs text-fg-muted break-all">{{ d.email }}</p>
                } @else {
                  <p class="text-xs text-fg-muted" data-invitable-no-email>Sem e-mail cadastrado</p>
                }
                @if (d.email && d.lastInviteStatus === 'EXPIRED') {
                  <span data-invitable-chip [class]="chip + ' mt-1 ' + roseTone"
                    >Convite expirado</span
                  >
                }
              </div>
              @if (!d.email) {
                <a
                  data-invitable-edit
                  [routerLink]="driverEditLink(d)"
                  class="shrink-0 min-h-11 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center
                         border border-edge bg-surface text-fg hover:bg-surface-muted
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
                >
                  Editar cadastro
                </a>
              } @else {
                <button
                  type="button"
                  (click)="invite.emit(d)"
                  [disabled]="sendingId() !== null"
                  [attr.aria-busy]="sendingId() === d.id ? 'true' : null"
                  class="shrink-0 min-h-11 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center
                       bg-primary-500 text-white hover:bg-primary-600 shadow-sm disabled:opacity-60
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
                >
                  @if (sendingId() === d.id) {
                    Enviando…
                  } @else {
                    {{ d.lastInviteStatus === 'EXPIRED' ? 'Reenviar convite' : 'Convidar' }}
                  }
                </button>
              }
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class InvitableDrivers {
  readonly createError = input<string | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly drivers = input<InvitableDriver[]>([]);
  /** The driver whose invite is in flight; every button waits while one is. */
  readonly sendingId = input<string | null>(null);
  readonly invite = output<InvitableDriver>();

  protected readonly chip = CHIP;
  protected readonly roseTone = CHIP_TONE.rose;

  protected driverEditLink(driver: InvitableDriver): string {
    return `/motoristas/${driver.id}/editar`;
  }
}
