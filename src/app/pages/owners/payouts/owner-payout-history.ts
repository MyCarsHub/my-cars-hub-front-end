import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { UiNext } from '../../../services/ui-next.service';
import { formatBRL } from '../../../types/dashboard.types';
import { OwnerPayoutRow } from '../../../types/owner.types';
import { monthTitle } from '../../../utils/expenses-view';
import { periodChip, periodWord } from '../../../utils/owner-payout-now';
import { monthCents, openLine, payoutChip } from '../../../utils/owners-view';
import { BreakdownView, breakdownView } from '../../../utils/period-breakdown';

interface PeriodItem {
  key: string;
  /** "Novembro" ou "07/12 a 13/12". */
  name: string;
  /** O chip do visual novo; o de hoje é `view.chip`. */
  chip: ReturnType<typeof periodChip>;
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
 * No visual novo é um cartão só, "Repasses anteriores"; o mês com vários períodos leva o total em cima.
 * Tudo como o back mandou: a tela não soma. Cada período abre a prestação de contas dele.
 */
@Component({
  selector: 'app-owner-payout-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ListGroup, ListRow, ListChevron, PageCard, StatusChip],
  host: { class: 'block' },
  template: `
    @if (next()) {
      <app-page-card [title]="newer() ? 'Outros repasses' : 'Repasses anteriores'">
        <div class="p-4 sm:p-6">
          @for (m of months(); track m.month) {
            @if (m.periods.length > 1) {
              <p class="flex items-baseline justify-between gap-3 pt-3 text-sm text-fg-muted first:pt-0" data-owner-history-total>
                <span>{{ m.heading }}</span>
                <span class="text-right tabular-nums">{{ m.total }}{{ m.open ? ', ' + m.open : '' }}</span>
              </p>
            }
            @for (p of m.periods; track p.key) {
              <a
                data-owner-month
                [routerLink]="['/proprietarios', ownerId(), 'repasse']"
                [queryParams]="{ periodo: p.key }"
                [attr.aria-label]="p.name + ', ' + p.view.amount + ', ' + p.chip.label"
                class="press flex min-h-14 items-center justify-between gap-3 rounded-xl py-2 focus:outline-none
                       focus-visible:ring-2 focus-visible:ring-primary-400"
              >
                <span class="min-w-0">
                  <span class="block text-base text-fg tabular-nums first-letter:uppercase">{{ p.name }}</span>
                  @if (p.view.paidIn ?? p.view.later ?? p.view.carried; as line) {
                    <span class="mt-0.5 block text-sm text-fg-muted tabular-nums">{{ line }}</span>
                  }
                </span>
                <span class="flex flex-none flex-col items-end gap-1">
                  <span class="text-base text-fg tabular-nums" data-period-amount>{{ p.view.amount }}</span>
                  <app-status-chip [tone]="p.chip.tone" size="sm" data-period-chip>{{ p.chip.label }}</app-status-chip>
                </span>
              </a>
            }
          } @empty {
            <p class="text-base text-fg-muted">Nenhum repasse registrado.</p>
          }
        </div>
      </app-page-card>
    } @else {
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
              @if (p.view.later; as line) { <small class="tabular-nums">{{ line }}</small> }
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
    }
  `,
})
export class OwnerPayoutHistory {
  protected readonly next = inject(UiNext).on;
  readonly ownerId = input.required<string>();
  /** Os meses do back, do mais novo. */
  readonly rows = input.required<readonly OwnerPayoutRow[]>();
  readonly today = input.required<string>();
  /** O período que já está no cartão laranja (visual novo): não se repete aqui. */
  readonly focus = input<string | null>(null);

  /** Há período mais novo que o do cartão: "anteriores" não serviria. */
  protected readonly newer = computed(() => {
    const all = this.rows().flatMap((r) => r.periods ?? []);
    const start = all.find((p) => p.key === this.focus())?.start;
    return start !== undefined && all.some((p) => p.start > start);
  });

  /** Sem o mês que só tinha o período do cartão. */
  private readonly shown = computed(() =>
    this.rows().filter((r) => !this.focus() || (r.periods ?? []).some((p) => p.key !== this.focus())),
  );
  protected readonly months = computed<MonthItem[]>(() =>
    this.shown().map((r) => ({
      month: r.month,
      heading: monthTitle(r.month),
      total: formatBRL(monthCents(r)),
      open: openLine(r),
      chip: payoutChip(r.status),
      periods: (r.periods ?? [])
        .filter((p) => p.key !== this.focus())
        .sort((a, b) => b.start.localeCompare(a.start))
        .map((p) => ({
          key: p.key,
          name: periodWord(p),
          chip: periodChip(p, this.today()),
          view: breakdownView(p, this.today()),
        })),
    })),
  );
}
