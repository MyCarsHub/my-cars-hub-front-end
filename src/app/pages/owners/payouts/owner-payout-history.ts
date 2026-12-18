import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { formatBRL } from '../../../types/dashboard.types';
import { OwnerPayoutRow } from '../../../types/owner.types';
import { monthTitle } from '../../../utils/expenses-view';
import { openLine, payoutChip } from '../../../utils/owners-view';
import { BreakdownView, breakdownView } from '../../../utils/period-breakdown';

interface PeriodItem {
  key: string;
  view: BreakdownView;
}

interface MonthItem {
  month: string;
  heading: string;
  total: string;
  open: string | null;
  chip: ReturnType<typeof payoutChip>;
  periods: PeriodItem[];
}

/**
 * "Repasses" do detalhe do proprietário: cada mês (`/v1/owners/{id}/payouts`) com o total e o
 * que falta, e dentro dele cada período com o chip, o trazido de antes e com quem foi pago.
 * Tudo como o back mandou: a tela não soma. Cada período abre a prestação de contas dele.
 */
@Component({
  selector: 'app-owner-payout-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ListGroup, ListRow, ListChevron, StatusChip],
  host: { class: 'block' },
  template: `
    @for (m of months(); track m.month) {
      <app-list-group [heading]="m.heading" data-owner-history-month>
        <div appListRow data-owner-history-total>
          <span class="t">
            <b>Total do mês</b>
            @if (m.open) { <small class="tabular-nums">{{ m.open }}</small> }
          </span>
          <span class="v tabular-nums">{{ m.total }}</span>
          <app-status-chip [tone]="m.chip.tone" size="sm">{{ m.chip.label }}</app-status-chip>
        </div>
        @for (p of m.periods; track p.key) {
          <a
            appListRow
            data-owner-month
            [routerLink]="['/proprietarios', ownerId(), 'repasse']"
            [queryParams]="{ periodo: p.key }"
            [attr.aria-label]="p.view.range + ', ' + p.view.amount + ', ' + p.view.chip.label"
          >
            <span class="t">
              <b class="tabular-nums">{{ p.view.range }}</b>
              @if (p.view.paidIn; as line) { <small data-period-paid-in>{{ line }}</small> }
              @if (p.view.carried; as line) { <small class="tabular-nums" data-period-carried>{{ line }}</small> }
            </span>
            <span class="v tabular-nums" data-period-amount>{{ p.view.amount }}</span>
            <app-status-chip [tone]="p.view.chip.tone" size="sm" data-period-chip>{{ p.view.chip.label }}</app-status-chip>
            <app-list-chevron />
          </a>
        }
      </app-list-group>
    } @empty {
      <app-list-group heading="Repasses">
        <div appListRow><span class="t"><small>Nenhum repasse ainda.</small></span></div>
      </app-list-group>
    }
  `,
})
export class OwnerPayoutHistory {
  readonly ownerId = input.required<string>();
  /** Os meses do back, do mais novo. */
  readonly rows = input.required<readonly OwnerPayoutRow[]>();
  readonly today = input.required<string>();

  protected readonly months = computed<MonthItem[]>(() =>
    this.rows().map((r) => ({
      month: r.month,
      heading: monthTitle(r.month),
      total: formatBRL(r.totalCents),
      open: openLine(r),
      chip: payoutChip(r.status),
      periods: [...(r.periods ?? [])]
        .sort((a, b) => b.start.localeCompare(a.start))
        .map((p) => ({ key: p.key, view: breakdownView(p, this.today()) })),
    })),
  );
}
