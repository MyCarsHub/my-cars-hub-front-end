import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  ReimbursementItem,
  ReimbursementList,
} from '../../../components/owner-payouts/reimbursement-list';
import { formatBRL } from '../../../types/dashboard.types';
import { PayoutFine, PayoutFrequency, PayoutLine } from '../../../types/owner.types';
import { ReimbursementLine, StatementCar } from '../../../types/owner-period.types';
import { fineLine, fullDate, shortDate } from '../../../utils/owners-view';
import { dueEvery, feeShort, frequencyNoun, rentWeekLabel } from '../../../utils/payout-periods';

interface DeductionRow {
  title: string;
  detail: string;
  cents: number;
}

function expenseRow(e: PayoutLine): DeductionRow {
  return { title: e.description || 'Despesa', detail: shortDate(e.date), cents: e.cents };
}

function fineRow(f: PayoutFine): DeductionRow {
  const line = fineLine(f);
  return { title: line.title, detail: line.detail, cents: f.payer === 'OWNER' ? f.cents : 0 };
}

/**
 * Um carro no extrato, na ordem da prestação de contas: o carro e o aluguel, o aluguel da
 * semana menos a taxa (= a repassar), as despesas reembolsadas (+, sem taxa) e os descontos.
 * Lançamentos de períodos sem recebimento chegam aqui como "De períodos anteriores".
 */
@Component({
  selector: 'app-statement-car',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, ReimbursementList],
  host: { class: 'block' },
  template: `
    @let c = car();
    <section class="rounded-2xl bg-surface p-5 lg:p-7 flex flex-col gap-6 statement-block" [attr.aria-label]="'Carro ' + c.plate">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-[0.08em] text-fg-subtle">Veículo</p>
          <h3 class="mt-1 text-lg font-semibold text-fg text-balance">{{ title() }}</h3>
          <p class="mt-0.5 text-sm font-mono tracking-wider text-fg-soft" data-car-plate>{{ c.plate }}</p>
        </div>
        @if (c.status === 'NOT_RECEIVED') {
          <app-status-chip tone="neutral" size="sm">Sem recebimento</app-status-chip>
        }
      </header>

      @if (firstRent(); as rent) {
        <dl class="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 text-sm">
          <div>
            <dt class="text-fg-subtle">Início do aluguel</dt>
            <dd class="mt-0.5 font-medium text-fg tabular-nums">{{ date(rent.rentalStartDate) }}</dd>
          </div>
          <div>
            <dt class="text-fg-subtle">Aluguel por {{ noun() }}</dt>
            <dd class="mt-0.5 font-medium text-fg tabular-nums">{{ money(rent.cents) }}</dd>
          </div>
          <div>
            <dt class="text-fg-subtle">Vencimento</dt>
            <dd class="mt-0.5 font-medium text-fg">{{ every(rent.dueDate) }}</dd>
          </div>
          <div>
            <dt class="text-fg-subtle">Próximo vencimento</dt>
            <dd class="mt-0.5 font-medium text-fg tabular-nums">{{ date(c.nextDueDate) }}</dd>
          </div>
        </dl>
      }

      <div class="flex flex-col gap-1">
        <h4 class="text-sm font-semibold text-fg mb-1">Aluguel</h4>
        @for (r of c.rentLines; track $index) {
          <div class="flex items-baseline justify-between gap-4 py-1" data-rent-line>
            <span class="min-w-0 text-sm text-fg-soft">
              Aluguel da {{ week(r) }}
              <span class="block text-xs text-fg-subtle">vencimento {{ short(r.dueDate) }}{{ r.paidDate ? ' · pago ' + short(r.paidDate) : '' }}</span>
            </span>
            <span class="text-sm font-medium text-fg tabular-nums whitespace-nowrap">{{ money(r.cents) }}</span>
          </div>
        } @empty {
          <p class="text-sm text-fg-muted py-1">Nenhum aluguel recebido neste período.</p>
        }
        <div class="flex items-baseline justify-between gap-4 py-1" data-fee-line>
          <span class="text-sm text-fg-soft">Taxa de administração ({{ fee() }})</span>
          <span class="text-sm font-medium text-fg tabular-nums whitespace-nowrap">− {{ money(c.feeCents) }}</span>
        </div>
        <div class="flex items-baseline justify-between gap-4 pt-2" data-net-line>
          <span class="text-sm font-semibold text-fg">Aluguel a repassar</span>
          <span class="text-base font-semibold text-fg tabular-nums whitespace-nowrap">{{ money(c.netRentCents) }}</span>
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-fg">Despesas reembolsadas <span class="font-normal text-fg-subtle">· sem taxa</span></h4>
          @if (!locked()) {
            <button
              type="button"
              data-car-add-reimbursement
              (click)="add.emit(c.vehicleId)"
              class="press no-print min-h-11 -mr-2 px-3 rounded-xl text-sm font-semibold text-primary-700 dark:text-primary-400
                     hover:bg-surface-muted inline-flex items-center gap-1.5
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [attr.aria-label]="'Adicionar reembolso ao carro ' + c.plate"
            >
              <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              Adicionar
            </button>
          }
        </div>
        @if (current().length > 0) {
          <app-reimbursement-list class="-mx-3" [items]="current()" [locked]="locked()" (edit)="edit.emit($event)" (remove)="remove.emit($event)" />
        } @else if (carried().length === 0) {
          <p class="text-sm text-fg-muted">Nenhuma despesa reembolsada neste período.</p>
        }
        @if (carried().length > 0) {
          <p class="mt-2 text-xs font-semibold uppercase tracking-[0.08em] text-fg-subtle">De períodos anteriores</p>
          <app-reimbursement-list
            class="-mx-3"
            label="Reembolsos de períodos anteriores"
            [items]="carried()"
            [locked]="locked()"
            (edit)="edit.emit($event)"
            (remove)="remove.emit($event)"
          />
        }
        @if (c.reimbursementsCents > 0) {
          <div class="flex items-baseline justify-between gap-4 pt-1" data-reimbursements-total>
            <span class="text-sm font-semibold text-fg">Total reembolsado</span>
            <span class="text-base font-semibold text-fg tabular-nums whitespace-nowrap">+ {{ money(c.reimbursementsCents) }}</span>
          </div>
        }
      </div>

      @if (deductions().length > 0) {
        <div class="flex flex-col gap-1" data-deductions>
          <h4 class="text-sm font-semibold text-fg mb-1">Descontos</h4>
          @for (d of deductions(); track $index) {
            <div class="flex items-baseline justify-between gap-4 py-1">
              <span class="min-w-0 text-sm text-fg-soft">{{ d.title }}<span class="block text-xs text-fg-subtle">{{ d.detail }}</span></span>
              <span class="text-sm font-medium text-fg tabular-nums whitespace-nowrap">{{ d.cents > 0 ? '− ' + money(d.cents) : 'sem desconto' }}</span>
            </div>
          }
        </div>
      }

      @if (c.carriedNetCents !== 0) {
        <p class="text-xs text-fg-subtle text-pretty" data-carried-net>
          De períodos anteriores sem aluguel recebido: {{ c.carriedNetCents > 0 ? '+' : '−' }} {{ money(abs(c.carriedNetCents)) }} neste total.
        </p>
      }

      @if (showTotal()) {
        <div class="flex items-baseline justify-between gap-4 rounded-xl bg-surface-sunken dark:bg-canvas px-4 py-3" data-car-total>
          <span class="text-sm font-semibold text-fg">Repasse deste carro</span>
          <span class="text-base font-bold text-fg tabular-nums">{{ money(c.totalCents) }}</span>
        </div>
      }
    </section>
  `,
})
export class StatementCarSection {
  readonly car = input.required<StatementCar>();
  readonly frequency = input.required<PayoutFrequency>();
  /** Período repassado: reembolsos travados. */
  readonly locked = input(false);
  /** Com mais de um carro, cada um mostra o próprio total. */
  readonly showTotal = input(false);
  readonly add = output<string>();
  readonly edit = output<ReimbursementItem>();
  readonly remove = output<ReimbursementItem>();

  protected readonly title = computed(() => {
    const c = this.car();
    return [c.brand, c.model].filter(Boolean).join(' ') || 'Veículo';
  });
  protected readonly firstRent = computed(() => this.car().rentLines[0] ?? null);
  protected readonly noun = computed(() => frequencyNoun(this.frequency()));
  protected readonly fee = computed(() => feeShort(this.car().feeType, this.car().feeValue));
  protected readonly current = computed(() => this.items(this.car().reimbursements));
  protected readonly carried = computed(() => this.items(this.car().carriedReimbursements));
  protected readonly deductions = computed<DeductionRow[]>(() => {
    const c = this.car();
    return [
      ...c.expenses.map(expenseRow),
      ...c.fines.map(fineRow),
      ...c.carriedExpenses.map((e) => ({ ...expenseRow(e), detail: `${shortDate(e.date)} · período anterior` })),
      ...c.carriedFines.map((f) => ({ ...fineRow(f), detail: `${fineRow(f).detail} · período anterior` })),
    ];
  });

  private items(lines: readonly ReimbursementLine[]): ReimbursementItem[] {
    const vehicleId = this.car().vehicleId;
    return lines.map((l) => ({ ...l, vehicleId }));
  }

  protected abs(cents: number): number {
    return Math.abs(cents);
  }

  protected money(cents: number): string {
    return formatBRL(cents);
  }

  protected date(iso: string | null): string {
    return fullDate(iso);
  }

  protected short(iso: string): string {
    return shortDate(iso);
  }

  protected every(dueDate: string): string {
    return dueEvery(this.frequency(), dueDate);
  }

  protected readonly week = rentWeekLabel;
}
