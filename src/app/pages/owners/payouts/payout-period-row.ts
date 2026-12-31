import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { formatBRL } from '../../../types/dashboard.types';
import { PeriodOwnerRow } from '../../../types/owner-period.types';
import { carCountLabel, initials } from '../../../utils/owners-view';
import { dayMonth, periodRange } from '../../../utils/payout-periods';
import { breakdownChip, carriedLine, laterLine, missingLine } from '../../../utils/period-breakdown';

/**
 * Um proprietário no período: iniciais, nome, carros, total e situação (cor só no chip). O
 * cartão inteiro abre o extrato (link esticado sobre o nome); "Marcar como repassado" fica
 * por cima, para o atalho não precisar abrir o extrato.
 */
@Component({
  selector: 'app-payout-period-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusChip],
  host: { class: 'block' },
  template: `
    <div
      data-period-row
      class="group relative rounded-2xl bg-surface px-4 py-3.5 lg:px-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6
             shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-none transition-[background-color,scale] duration-150
             has-[a:active]:scale-[0.99] motion-reduce:has-[a:active]:scale-100"
    >
      <div class="flex items-center gap-3 min-w-0 flex-1">
        <span
          aria-hidden="true"
          class="size-11 shrink-0 rounded-full bg-surface-sunken dark:bg-canvas text-fg-soft grid place-items-center text-sm font-semibold"
        >{{ avatar() }}</span>
        <span class="min-w-0">
          <a
            [routerLink]="['/proprietarios', row().ownerId, 'repasse']"
            [queryParams]="{ periodo: row().period.key }"
            data-period-open
            class="block font-semibold text-fg truncate rounded-md after:absolute after:inset-0 after:rounded-2xl after:content-['']
                   focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-400"
          >{{ row().ownerName }}</a>
          <span class="block text-sm text-fg-subtle truncate">{{ subline() }}</span>
        </span>
      </div>

      <div class="flex items-center justify-between gap-3 lg:justify-end lg:shrink-0">
        <span class="flex flex-col items-start lg:items-end gap-1">
          <span class="text-lg font-bold text-fg tabular-nums leading-none" data-period-total>{{ total() }}</span>
          @if (carried(); as c) {
            <span class="text-xs text-fg-subtle tabular-nums" data-period-carried>{{ c }}</span>
          }
          <app-status-chip [tone]="chip().tone" size="sm" data-period-chip>{{ chip().label }}</app-status-chip>
        </span>
        @if (row().status === 'PENDING' && markable()) {
          <button
            type="button"
            data-period-mark
            [disabled]="opening()"
            [attr.aria-busy]="opening()"
            (click)="mark.emit(row())"
            class="press relative z-[1] min-h-11 px-4 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold
                   shadow-sm transition-colors duration-150 disabled:opacity-60
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            <span class="lg:hidden">Repassar</span><span class="hidden lg:inline">Marcar como repassado</span>
          </button>
        }
      </div>
    </div>
  `,
})
export class PayoutPeriodRowItem {
  readonly row = input.required<PeriodOwnerRow>();
  /** O período da página: o do proprietário pode ser outro (datas escolhidas, troca de frequência). */
  readonly pageStart = input.required<string>();
  readonly pageEnd = input.required<string>();
  /** Já dá para marcar (num back anterior, só depois que o período termina). */
  readonly markable = input(true);
  /** "Marcar" foi tocado e o extrato do proprietário está sendo lido. */
  readonly opening = input(false);
  /** Hoje (São Paulo): separa "A receber" (período correndo) de "Pendente". */
  readonly today = input.required<string>();
  readonly mark = output<PeriodOwnerRow>();

  protected readonly avatar = computed(() => initials(this.row().ownerName));
  protected readonly chip = computed(() =>
    breakdownChip(
      {
        ...this.row(),
        status: (this.row().differenceCents ?? 0) > 0 ? 'PARTIAL' : this.row().status,
        end: this.row().period.end,
      },
      this.today(),
    ),
  );
  /** O que foi pago; em aberto, o valor a repassar, igual ao do extrato e ao da folha de marcar. */
  protected readonly total = computed(() => {
    const r = this.row();
    return formatBRL(r.paidAmountCents ?? r.amountDueCents ?? r.totalCents);
  });
  /**
   * Só informa: já está dentro do total, nunca é somado de novo. Sem `amountDueCents`, o total
   * de um repasse em aberto não traz o que veio de antes: a linha "inclui" não aparece.
   */
  protected readonly carried = computed(() => {
    const r = this.row();
    if (r.amountDueCents == null && r.status !== 'PAID') return null;
    return carriedLine(r.carriedFromEarlierCents ?? 0);
  });
  protected readonly subline = computed(() => {
    const r = this.row();
    const parts = [carCountLabel(r.carCount)];
    const { start, end } = r.period;
    // O back não diz na lista por que o período difere do da página: só o intervalo, que é fato.
    if (start !== this.pageStart() || end !== this.pageEnd()) parts.push(periodRange(r.period));
    const later = missingLine(r.differenceCents) ?? laterLine(r.differenceCents);
    if (later) parts.push(later);
    if (r.status === 'PAID' && !r.paidOn && r.markedAt) parts.push(`marcado em ${dayMonth(r.markedAt)}`);
    return parts.join(' · ');
  });
}
