import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { formatBRL } from '../../../types/dashboard.types';
import { OwnerPayoutRow } from '../../../types/owner.types';
import { monthTitle } from '../../../utils/expenses-view';
import { periodChip, periodWord } from '../../../utils/owner-payout-now';
import { monthCents, openLine } from '../../../utils/owners-view';
import { BreakdownView, breakdownView } from '../../../utils/period-breakdown';

interface PeriodItem {
  key: string;
  /** "Novembro" ou "07/12 a 13/12". */
  name: string;
  chip: ReturnType<typeof periodChip>;
  view: BreakdownView;
}

interface MonthItem {
  month: string;
  heading: string;
  total: string;
  open: string | null;
  periods: PeriodItem[];
}

/**
 * "Repasses anteriores" do detalhe do proprietário: um cartão só, com cada período, o chip dele, o
 * trazido de antes e com quem foi pago; o mês com vários períodos leva o total em cima
 * (`/v1/owners/{id}/payouts`). Tudo como o back mandou: a tela não soma. Cada período abre a
 * prestação de contas dele.
 */
@Component({
  selector: 'app-owner-payout-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageCard, StatusChip],
  host: { class: 'block' },
  template: `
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
  `,
})
export class OwnerPayoutHistory {
  readonly ownerId = input.required<string>();
  /** Os meses do back, do mais novo. */
  readonly rows = input.required<readonly OwnerPayoutRow[]>();
  readonly today = input.required<string>();
  /** O período que já está no cartão laranja: não se repete aqui. */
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
