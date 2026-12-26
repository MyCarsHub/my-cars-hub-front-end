import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { recordRights } from '../../services/record-rights';
import { formatBRL } from '../../types/dashboard.types';
import { Owner } from '../../types/owner.types';
import { OwnerRow, carCountLabel, initials, openLine, payoutChip } from '../../utils/owners-view';

/**
 * A lista no computador (lg+), como a tabela do canvas: Nome, Carros, Repasse do mês,
 * Situação, Cadastro e Ações. A linha inteira abre o proprietário; o nome é o link do teclado.
 * Sem linhas entre as informações: a separação é o espaço e o realce do hover.
 */
@Component({
  selector: 'app-owners-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsMenu, StatusChip],
  host: { class: 'block' },
  template: `
    <table class="w-full text-sm" aria-label="Proprietários">
      <thead class="text-xs text-fg-subtle uppercase tracking-wide">
        <tr>
          <th scope="col" class="px-3 py-3 font-medium text-left">Nome</th>
          <th scope="col" class="px-3 py-3 font-medium text-left w-[88px]">Carros</th>
          <th scope="col" class="px-3 py-3 font-medium text-left w-[168px] whitespace-nowrap">Repasse de {{ monthLower() }}</th>
          <th scope="col" class="px-3 py-3 font-medium text-left w-[128px]">Situação</th>
          <th scope="col" class="px-3 py-3 font-medium text-left w-[176px]">Cadastro</th>
          <th scope="col" class="px-3 py-3 font-medium text-right w-16">Ações</th>
        </tr>
      </thead>
      <tbody>
        @for (r of rows(); track r.owner.id) {
          <tr data-owner-row class="hover:bg-surface-muted cursor-pointer align-middle" (click)="open(r.owner)">
            <td class="px-3 py-1.5 min-w-[12rem]">
              <a
                data-owner-open
                (click)="$event.stopPropagation()"
                [routerLink]="['/proprietarios', r.owner.id]"
                class="inline-flex items-center gap-3 min-h-11 font-medium text-fg rounded-lg focus:outline-none
                       focus-visible:ring-2 focus-visible:ring-primary-400"
              >
                <span
                  aria-hidden="true"
                  class="size-9 shrink-0 rounded-full bg-surface-strong text-fg-soft grid place-items-center text-sm font-semibold"
                >{{ initials(r.owner.fullName) }}</span>
                <span data-owner-name class="break-words min-w-0">{{ r.owner.fullName }}</span>
              </a>
            </td>
            <td class="px-3 py-1.5 text-fg-soft whitespace-nowrap">{{ carCountLabel(r.owner.vehicleCount) }}</td>
            <td class="px-3 py-1.5 font-semibold text-fg tabular-nums whitespace-nowrap">
              {{ money(r.payout?.totalCents) }}
              @if (openLine(r.payout); as o) {
                <span class="block text-xs font-normal text-fg-subtle" data-owner-open-cents>{{ o }}</span>
              }
            </td>
            <td class="px-3 py-1.5">
              @if (r.payout; as p) {
                @let chip = payoutChip(p.status);
                <app-status-chip [tone]="chip.tone" size="sm">{{ chip.label }}</app-status-chip>
              }
            </td>
            <td class="px-3 py-1.5">
              @if (r.owner.complete) {
                <span class="text-fg-subtle">Completo</span>
              } @else {
                <app-status-chip data-incomplete-chip tone="neutral" size="sm">Cadastro incompleto</app-status-chip>
              }
            </td>
            <td class="px-3 py-1.5 text-right" (click)="$event.stopPropagation()">
              <app-actions-menu [label]="'Ações de ' + r.owner.fullName" [menuWidth]="208">
                <a role="menuitem" [routerLink]="['/proprietarios', r.owner.id, 'repasse']" [queryParams]="{ mes: month() }"
                  class="flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px]">Ver prestação de contas</a>
                @if (can.change()) {
                  <a role="menuitem" [routerLink]="['/proprietarios', r.owner.id, 'editar']"
                    class="flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px]">Editar</a>
                }
                @if (r.owner.vehicleCount === 0 && can.remove()) {
                  <button type="button" role="menuitem" data-owner-delete (click)="remove.emit(r.owner)"
                    class="w-full flex items-center gap-2 px-3 py-3 text-sm text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 min-h-[44px] text-left">Excluir</button>
                }
              </app-actions-menu>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class OwnersTable {
  protected readonly can = recordRights('PAYOUTS');
  private readonly router = inject(Router);

  readonly rows = input.required<readonly OwnerRow[]>();
  /** Mês escolhido no topo (`YYYY-MM`) e o nome dele em minúsculo ("dezembro"). */
  readonly month = input.required<string>();
  readonly monthLower = input.required<string>();
  readonly remove = output<Owner>();

  protected readonly initials = initials;
  protected readonly carCountLabel = carCountLabel;
  protected readonly payoutChip = payoutChip;
  protected readonly openLine = openLine;

  protected money(cents: number | null | undefined): string {
    return formatBRL(cents ?? 0);
  }

  protected open(o: Owner): void {
    void this.router.navigate(['/proprietarios', o.id]);
  }
}
