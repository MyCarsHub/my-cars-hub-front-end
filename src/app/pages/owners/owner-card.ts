import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { recordRights } from '../../services/record-rights';
import { formatBRL } from '../../types/dashboard.types';
import { Owner } from '../../types/owner.types';
import { OwnerRow, carCountLabel, initials, monthCents, openLine, payoutChip } from '../../utils/owners-view';

/**
 * Um proprietário na lista do celular (< lg), no molde do cartão de Membros: o toque no
 * cartão abre o proprietário; os 3 pontos têm Ver prestação de contas, Editar e Excluir.
 */
@Component({
  selector: 'app-owner-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsMenu, StatusChip],
  host: { class: 'block' },
  template: `
    <article data-owner-card class="rounded-xl border border-edge bg-surface p-4 pr-2 flex items-start gap-1">
      <a
        data-owner-open
        [routerLink]="['/proprietarios', row().owner.id]"
        [attr.aria-label]="'Abrir ' + row().owner.fullName"
        class="flex-1 min-w-0 flex items-start gap-3 rounded-lg focus:outline-none
               focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
      >
        <span
          aria-hidden="true"
          class="size-10 shrink-0 rounded-full bg-surface-strong text-fg-soft grid place-items-center text-sm font-semibold"
        >{{ initials(row().owner.fullName) }}</span>
        <span class="flex-1 min-w-0 flex flex-col">
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
            <span data-owner-name class="break-words min-w-0">{{ row().owner.fullName }}</span>
            @if (!row().owner.complete) {
              <app-status-chip data-incomplete-chip tone="neutral" size="sm">Cadastro incompleto</app-status-chip>
            }
          </span>
          <span class="mt-1 text-sm text-fg-muted">{{ cars() }}</span>
          <span class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <b class="text-[15px] font-semibold text-fg tabular-nums">{{ value() }}</b>
            @if (chip(); as c) {
              <app-status-chip [tone]="c.tone" size="sm">{{ c.label }}</app-status-chip>
            }
          </span>
          @if (open(); as o) {
            <span class="mt-1 text-xs text-fg-subtle tabular-nums" data-owner-open-cents>{{ o }}</span>
          }
        </span>
      </a>
      <app-actions-menu class="-mt-2.5" [label]="'Ações de ' + row().owner.fullName" [menuWidth]="208">
        <a role="menuitem" [routerLink]="['/proprietarios', row().owner.id, 'repasse']" [queryParams]="{ mes: month() }"
          class="flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px]">Ver prestação de contas</a>
        @if (can.change()) {
          <a role="menuitem" [routerLink]="['/proprietarios', row().owner.id, 'editar']"
            class="flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px]">Editar</a>
        }
        @if (row().owner.vehicleCount === 0 && can.remove()) {
          <button type="button" role="menuitem" data-owner-delete (click)="remove.emit(row().owner)"
            class="w-full flex items-center gap-2 px-3 py-3 text-sm text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 min-h-[44px] text-left">Excluir</button>
        }
      </app-actions-menu>
    </article>
  `,
})
export class OwnerCard {
  protected readonly can = recordRights('PAYOUTS');
  readonly row = input.required<OwnerRow>();
  /** Mês escolhido no topo (`YYYY-MM`): Ver prestação de contas abre este mês (proprietário mensal). */
  readonly month = input.required<string>();
  readonly remove = output<Owner>();

  protected readonly initials = initials;
  protected readonly cars = computed(() => carCountLabel(this.row().owner.vehicleCount));
  protected readonly value = computed(() => {
    const p = this.row().payout;
    return formatBRL(p ? monthCents(p) : 0);
  });
  protected readonly chip = computed(() => {
    const p = this.row().payout;
    return p ? payoutChip(p.status) : null;
  });
  protected readonly open = computed(() => openLine(this.row().payout));
}
