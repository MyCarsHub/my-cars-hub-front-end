import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { LayoutStore } from '../core/layouts/layout.store';
import { PageCard } from '../core/page-card/page-card';
import { SessionService } from '../../services/session.service';
import { OWNER_INVITE_PARAM } from '../../utils/owner-access-view';
import { OwnerInvitePicker } from './owner-invite-picker';

/** Os mesmos papéis que veem Proprietários no menu (`sidebar.ts`) e na rota (`roleGuard`). */
export const OWNER_INVITE_ROLES: readonly string[] = ['OWNER', 'MANAGER'];

/**
 * "Convidar proprietário" em Convites e em Membros. O convite do proprietário mora no detalhe
 * dele (`app-owner-access-card`); este atalho só escolhe QUEM e leva até lá com `?convidar=1`,
 * onde o formulário já abre. Um componente só, para as duas telas não divergirem.
 */
@Component({
  selector: 'app-owner-invite-shortcut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, BottomSheet, OwnerInvitePicker],
  host: { class: 'block' },
  template: `
    @if (allowed()) {
      <app-page-card title="Convidar proprietário" data-owner-invite-shortcut>
        @if (withIcon()) {
          <div cardIcon class="p-2 bg-primary-low dark:bg-primary-500/15 rounded-lg">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-primary-500 dark:text-primary-400"
              aria-hidden="true"
            >
              <path d="M19 17h2v-4l-2.5-5H6.5L4 13v4h2" />
              <circle cx="7.5" cy="17" r="2" />
              <circle cx="16.5" cy="17" r="2" />
            </svg>
          </div>
        }
        <div class="px-4 sm:px-6 pb-4 sm:pb-6 space-y-4">
          <p class="text-sm text-fg-muted text-pretty">
            O dono do carro acompanha os carros dele, repasses e multas.
          </p>
          <!-- O laranja só no texto, como o "Convidar" do cartão de acesso do proprietário. -->
          <button
            type="button"
            data-owner-invite-open
            aria-haspopup="dialog"
            (click)="open.set(true)"
            class="press w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-xl text-sm font-semibold border border-edge
                   bg-surface text-primary-700 dark:text-primary-300 hover:bg-surface-muted focus:outline-none focus-visible:ring-2
                   focus-visible:ring-primary-600 focus-visible:ring-offset-2"
          >
            Escolher proprietário
          </button>
        </div>
      </app-page-card>

      @if (open()) {
        <app-bottom-sheet
          title="Convidar proprietário"
          subtitle="Escolha quem vai receber o convite."
          [quietScroll]="true"
          (closed)="open.set(false)"
        >
          <app-owner-invite-picker (picked)="pick($event)" />
        </app-bottom-sheet>
      }
    }
  `,
})
export class OwnerInviteShortcut {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly layout = inject(LayoutStore);

  /** O ícone do cabeçalho, para as telas cujos cartões já têm um (Convites). */
  readonly withIcon = input(false);

  /**
   * Papel da empresa ativa lido do token, a mesma fonte do `roleGuard`. O tenant é lido só
   * como gatilho, como no menu (`sidebar.ts` `menuRole`): trocar de empresa grava o tenant
   * depois do token novo, então reavaliar ali já lê o papel novo.
   */
  protected readonly allowed = computed(() => {
    this.layout.selectedTenant();
    return OWNER_INVITE_ROLES.includes(this.session.getCompanyRoleFromToken() ?? '');
  });
  protected readonly open = signal(false);

  protected pick(ownerId: string): void {
    void this.router.navigate(['/proprietarios', ownerId], {
      queryParams: { [OWNER_INVITE_PARAM]: 1 },
    });
  }
}
