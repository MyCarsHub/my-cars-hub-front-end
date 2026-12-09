import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { InviteShareService } from '../../../services/invite-share.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import { partnerLinkLabel, partnerWhatsAppUrl } from './partner-copy';

const BUTTON =
  'press inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 no-underline transition-colors';

/**
 * O link de indicação com "Copiar link" e "WhatsApp" lado a lado (canvas Parceiros 1, 2 e 5).
 *
 * Os mesmos dois caminhos do convite (`app-invite-share`): copiar pelo `InviteShareService` (API da
 * área de transferência com a volta pelo textarea escondido) e um link real para `wa.me`, que
 * funciona sem script e nunca é tomado por pop-up. A mensagem é a do parceiro, não a do convite.
 */
@Component({
  selector: 'app-partner-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex min-w-0 flex-col gap-2" data-testid="partner-link">
      @if (showLabel()) {
        <span class="text-xs text-fg-subtle">Link de indicação</span>
      }
      <span class="font-mono text-sm font-semibold text-fg break-all" data-testid="partner-link-url">{{ label() }}</span>
      <div class="flex gap-2">
        <button
          type="button"
          data-testid="partner-copy"
          [class]="button + ' border border-edge bg-surface text-fg-body hover:bg-surface-muted focus-visible:ring-primary-400'"
          [attr.aria-label]="'Copiar o link de ' + partner().companyName"
          (click)="copy()"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            @if (copied()) {
              <polyline points="20 6 9 17 4 12" />
            } @else {
              <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            }
          </svg>
          {{ copied() ? 'Copiado' : 'Copiar link' }}
        </button>
        <a
          data-testid="partner-whatsapp"
          [href]="whatsAppUrl()"
          target="_blank"
          rel="noopener noreferrer"
          [class]="button + ' bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600'"
          [attr.aria-label]="'Enviar o link de ' + partner().companyName + ' pelo WhatsApp'"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.52 3.48A11.9 11.9 0 0 0 12 0C5.37 0 0 5.37 0 12a11.9 11.9 0 0 0 1.72 6.19L0 24l5.99-1.68A11.94 11.94 0 0 0 12 24c6.63 0 12-5.37 12-12 0-3.19-1.24-6.19-3.48-8.52zM12 22a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.55.99.99-3.47-.24-.36A9.9 9.9 0 0 1 2 12C2 6.48 6.48 2 12 2s10 4.48 10 10-4.48 10-10 10zm5.42-7.47c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.66.15-.2.3-.76.96-.93 1.15-.17.2-.35.22-.65.07-.3-.15-1.24-.46-2.36-1.46-.87-.78-1.46-1.73-1.63-2.03-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.66-1.6-.9-2.19-.24-.57-.48-.5-.66-.51h-.56c-.2 0-.5.07-.76.37-.26.3-1 1-1 2.44 0 1.44 1.03 2.83 1.17 3.03.15.2 2.04 3.11 4.94 4.36 2.9 1.25 2.9.83 3.42.78.52-.05 1.75-.71 2-1.4.24-.7.24-1.28.17-1.4-.07-.13-.27-.2-.57-.35z"/>
          </svg>
          WhatsApp
        </a>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ copied() ? 'Link copiado.' : '' }}</p>
    </div>
  `,
})
export class PartnerLink {
  private readonly share = inject(InviteShareService);
  private readonly notifications = inject(NotificationService);

  readonly partner = input.required<Pick<AdminPartner, 'companyName' | 'link'>>();
  /** "Link de indicação" acima do link (o card do celular); a tabela e o detalhe já têm o título. */
  readonly showLabel = input(false);

  protected readonly button = BUTTON;
  protected readonly copied = signal(false);
  protected readonly label = computed(() => partnerLinkLabel(this.partner().link));
  protected readonly whatsAppUrl = computed(() => partnerWhatsAppUrl(this.partner()));

  protected async copy(): Promise<void> {
    const ok = await this.share.copy(this.partner().link);
    this.copied.set(ok);
    if (ok) this.notifications.success('Link copiado');
    else this.notifications.error('Não foi possível copiar o link.');
  }
}
