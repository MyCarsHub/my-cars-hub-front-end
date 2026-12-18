import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerReimbursementsService } from '../../services/owner-reimbursements.service';
import { ReimbursementKind } from '../../types/owner-period.types';
import { formatBRL } from '../../types/dashboard.types';
import { openSignedUrl } from '../../utils/open-signed-url';
import { dayTime } from '../../utils/payout-periods';
import { kindLabel, placeLine } from '../../utils/reimbursements';
import { ActionsMenu } from '../core/actions-menu/actions-menu';

export interface ReimbursementItem {
  id: string;
  vehicleId: string;
  kind: ReimbursementKind;
  occurredAt: string;
  description: string | null;
  plaza: string | null;
  provider: string | null;
  cents: number;
  hasAttachment: boolean;
  /** Já entrou num repasse marcado: sem Editar nem Excluir. */
  settled?: boolean;
}

/**
 * As despesas reembolsadas, como a tabela da prestação de contas: data e hora, praça,
 * concessionária e valor (com +, porque somam ao repasse). No celular cada linha empilha;
 * no computador vira colunas. Sem linhas entre as informações: só espaço.
 * Ver anexo, Editar e Excluir ficam no menu de três pontos; `locked` (período repassado) e o
 * item `settled` (já repassado) tiram Editar e Excluir.
 */
@Component({
  selector: 'app-reimbursement-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu],
  host: { class: 'block' },
  template: `
    <div
      class="hidden lg:grid grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1fr)_8rem_2.75rem] gap-x-4 px-3 pb-1
             text-xs font-medium uppercase tracking-wide text-fg-subtle"
      aria-hidden="true"
    >
      <span>Data e hora</span><span>Praça / local</span><span>Concessionária</span><span class="text-right">Valor</span><span></span>
    </div>
    <ul class="flex flex-col gap-1" [attr.aria-label]="label()">
      @for (r of items(); track r.id; let i = $index) {
        <li
          data-rb-row
          class="enter-up grid grid-cols-[minmax(0,1fr)_auto_2.75rem] lg:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1fr)_8rem_2.75rem]
                 items-center gap-x-4 gap-y-0.5 rounded-xl px-3 py-2 hover:bg-surface-muted transition-colors duration-150"
          [style.--stagger-i]="i"
        >
          <span class="min-w-0 lg:order-none">
            <span class="block text-sm font-medium text-fg truncate lg:hidden">{{ title(r) }}</span>
            <span class="block text-xs lg:text-sm text-fg-subtle lg:text-fg-soft tabular-nums">
              {{ when(r.occurredAt) }}<span class="lg:hidden">{{ place(r) ? ' · ' + place(r) : '' }}</span>
            </span>
            @if (r.settled) {
              <span class="block text-xs font-medium text-fg-subtle" data-rb-settled>Já repassado</span>
            }
          </span>
          <span class="hidden lg:block min-w-0 text-sm text-fg truncate">
            {{ r.plaza || kind(r.kind) }}
            @if (extra(r); as note) {
              <span class="block text-xs text-fg-subtle truncate">{{ note }}</span>
            }
          </span>
          <span class="hidden lg:block min-w-0 text-sm text-fg-soft truncate">{{ r.provider || '—' }}</span>
          <span class="text-sm font-semibold text-fg tabular-nums text-right whitespace-nowrap" data-rb-value>+ {{ money(r.cents) }}</span>
          <span class="flex justify-end">
            @if (r.hasAttachment || canChange(r)) {
              <app-actions-menu [label]="'Ações do reembolso de ' + when(r.occurredAt)" [menuWidth]="200" [pop]="true">
                @if (r.hasAttachment) {
                  <button type="button" role="menuitem" (click)="openAttachment(r)"
                    class="w-full flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px] text-left">Ver comprovante</button>
                }
                @if (canChange(r)) {
                  <button type="button" role="menuitem" data-rb-edit (click)="edit.emit(r)"
                    class="w-full flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px] text-left">Editar</button>
                  <button type="button" role="menuitem" data-rb-delete (click)="remove.emit(r)"
                    class="w-full flex items-center gap-2 px-3 py-3 text-sm text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 min-h-[44px] text-left">Excluir</button>
                }
              </app-actions-menu>
            }
          </span>
        </li>
      }
    </ul>
  `,
})
export class ReimbursementList {
  private readonly service = inject(OwnerReimbursementsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly view = inject(DOCUMENT).defaultView;

  readonly items = input.required<readonly ReimbursementItem[]>();
  readonly label = input('Despesas reembolsadas');
  /** Período repassado: sem Editar nem Excluir. */
  readonly locked = input(false);
  readonly edit = output<ReimbursementItem>();
  readonly remove = output<ReimbursementItem>();

  protected readonly kind = kindLabel;
  protected readonly when = dayTime;
  protected readonly place = placeLine;

  protected canChange(r: ReimbursementItem): boolean {
    return !this.locked() && !r.settled;
  }

  protected title(r: ReimbursementItem): string {
    return r.description || kindLabel(r.kind);
  }

  /** A descrição só aparece quando diz algo além do tipo e da praça (o texto automático). */
  protected extra(r: ReimbursementItem): string | null {
    const auto = [kindLabel(r.kind), r.plaza].filter(Boolean).join(' · ');
    return r.description && r.description !== auto ? r.description : null;
  }

  protected money(cents: number): string {
    return formatBRL(cents);
  }

  protected openAttachment(r: ReimbursementItem): void {
    openSignedUrl(this.view, this.service.attachmentUrl(r.id), (err) =>
      this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível abrir o comprovante.')),
    );
  }
}
