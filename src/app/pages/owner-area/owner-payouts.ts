import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerPayoutCar, OwnerPayoutMonth, OwnerPayoutPeriod } from '../../types/owner-area.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthName, monthTitle, shiftMonth } from '../../utils/expenses-view';
import { fullDate } from '../../utils/owners-view';
import { BreakdownView, breakdownView } from '../../utils/period-breakdown';
import { payoutChip } from './owner-area-view';
import { OwnerPageHeader } from './owner-page-header';
import { OwnerState } from './owner-state';

interface Line {
  label: string;
  value: string;
}

interface PeriodRow {
  period: OwnerPayoutPeriod;
  view: BreakdownView;
  detail: string;
}

interface CarBlock {
  car: OwnerPayoutCar;
  lines: Line[];
  total: string;
}

/** Quantos meses para trás o seletor vai: dois anos de extrato. */
const MONTHS_BACK = 24;

/** Repasses: um mês por vez, com o total (verde) e a conta de cada carro. */
@Component({
  selector: 'app-owner-payouts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup, ListRow, StatusChip, OwnerPageHeader, OwnerState],
  template: `
    <app-owner-page-header title="Repasses" subtitle="O que a locadora repassa a você, mês a mês.">
      <div
        class="flex items-center gap-1 rounded-full bg-surface p-1"
        role="group"
        aria-label="Escolher o mês"
        data-owner-month-picker
      >
        <button
          type="button"
          (click)="step(-1)"
          [disabled]="!canGoBack()"
          aria-label="Mês anterior"
          data-owner-month-prev
          class="owner-press flex size-11 items-center justify-center rounded-full text-fg-body
                 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2
                 focus-visible:ring-primary-500"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <span
          class="owner-num min-w-[10.5rem] text-center text-[15px] font-semibold text-fg"
          aria-live="polite"
          data-owner-month-label
          >{{ title() }}</span
        >
        <button
          type="button"
          (click)="step(1)"
          [disabled]="!canGoForward()"
          aria-label="Próximo mês"
          data-owner-month-next
          class="owner-press flex size-11 items-center justify-center rounded-full text-fg-body
                 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2
                 focus-visible:ring-primary-500"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
    </app-owner-page-header>

    @if (loading()) {
      <app-owner-state kind="loading" />
    } @else if (error()) {
      <app-owner-state
        kind="error"
        message="Não conseguimos carregar este repasse. Confira a conexão e tente de novo."
        (retry)="load()"
      />
    } @else if (payout(); as p) {
      <section
        class="owner-rise rounded-3xl bg-surface p-5 lg:p-7"
        aria-label="Total do mês"
        data-owner-payout-summary
      >
        <div class="flex items-start justify-between gap-3">
          <p class="text-sm font-medium text-fg-muted">Total do mês</p>
          <app-status-chip [tone]="chip().tone" size="sm">{{ chip().label }}</app-status-chip>
        </div>
        <p
          class="owner-num mt-3 text-[40px] font-bold leading-none tracking-tight
                 text-emerald-700 dark:text-emerald-400 lg:text-[48px]"
          data-owner-payout-month-total
        >
          {{ total() }}
        </p>
        <p class="mt-3 text-sm text-fg-subtle">{{ statusLine() }}</p>
      </section>

      @if (periods().length > 0) {
        <h2 class="owner-rise px-1.5 pb-2 pt-6 text-[13px] font-semibold text-fg-muted" style="--i: 1">
          {{ periodsHeading() }}
        </h2>
        <app-list-group class="owner-rise" style="--i: 1" data-owner-payout-periods>
          @for (row of periods(); track row.period.key) {
            <div appListRow data-owner-payout-period>
              <span class="t">
                <b class="owner-num">{{ row.view.range }}</b>
                <small class="owner-num">{{ row.detail }}</small>
                @if (row.view.paidIn; as line) { <small data-period-paid-in>{{ line }}</small> }
                @if (row.view.carried; as line) { <small class="owner-num" data-period-carried>{{ line }}</small> }
              </span>
              <span class="flex flex-col items-end gap-1.5">
                <span class="v owner-num font-semibold text-fg!">{{ row.view.amount }}</span>
                <app-status-chip [tone]="row.view.chip.tone" size="sm" data-period-chip>{{ row.view.chip.label }}</app-status-chip>
              </span>
            </div>
          }
        </app-list-group>
      }

      @if (cars().length === 0) {
        <app-owner-state
          class="mt-3"
          kind="empty"
          title="Sem movimento neste mês"
          [message]="emptyMessage()"
        />
      } @else {
        <h2 class="owner-rise px-1.5 pb-2 pt-6 text-[13px] font-semibold text-fg-muted" style="--i: 1">
          Por carro
        </h2>
        <div class="grid gap-3 lg:grid-cols-2 lg:gap-4">
          @for (block of cars(); track block.car.plate; let i = $index) {
            <app-list-group class="owner-rise" [style.--i]="i + 2">
              <div appListRow data-owner-payout-car>
                <span class="t">
                  <b class="owner-num">{{ block.car.plate }}</b>
                  <small>{{ block.car.title }}{{ block.car.driverName ? ' · ' + block.car.driverName : '' }}</small>
                </span>
              </div>
              <dl class="px-4 pb-2">
                @for (line of block.lines; track line.label) {
                  <div class="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <dt class="text-fg-muted">{{ line.label }}</dt>
                    <dd class="owner-num text-fg-body">{{ line.value }}</dd>
                  </div>
                }
                <div class="flex items-baseline justify-between gap-3 pb-2 pt-3">
                  <dt class="text-[15px] font-semibold text-fg">Seu repasse</dt>
                  <dd class="owner-num text-[17px] font-bold text-emerald-700 dark:text-emerald-400">
                    {{ block.total }}
                  </dd>
                </div>
              </dl>
            </app-list-group>
          }
        </div>
      }
    }
  `,
})
export class OwnerPayouts implements OnInit {
  private readonly api = inject(OwnerAreaService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private inflight: Subscription | null = null;

  private readonly today = todayInBusinessTz();
  private readonly currentMonth = this.today.slice(0, 7);
  protected readonly month = signal(this.currentMonth);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly payout = signal<OwnerPayoutMonth | null>(null);

  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly emptyMessage = computed(
    () => `Nenhum carro seu teve aluguel, despesa ou multa descontada em ${monthName(this.month())}.`,
  );
  protected readonly canGoForward = computed(() => this.month() < this.currentMonth);
  protected readonly canGoBack = computed(
    () => this.month() > shiftMonth(this.currentMonth, -MONTHS_BACK),
  );
  protected readonly chip = computed(() => payoutChip(this.payout()?.status ?? 'PENDING'));
  protected readonly total = computed(() => formatBRL(this.payout()?.totalCents ?? 0));
  protected readonly statusLine = computed(() => {
    const p = this.payout();
    if (p?.status === 'PAID') {
      return p.paidAt ? `Pix enviado em ${fullDate(p.paidAt)}.` : 'Repasse já enviado.';
    }
    if (p?.status === 'PARTIAL') return 'Parte deste mês já foi repassada; o resto ainda vai.';
    if (p?.status === 'NOT_RECEIVED') return 'Nada foi recebido neste mês: não há repasse.';
    return 'A locadora ainda vai enviar este repasse.';
  });
  /**
   * Semanas ou quinzenas que terminam no mês, como o back mandou (o período único de quem
   * recebe por mês é o próprio mês e não se repete aqui).
   */
  protected readonly periods = computed<PeriodRow[]>(() => {
    const list = this.payout()?.periods ?? [];
    if (list.length === 1 && daysBetween(list[0].start, list[0].end) > 16) return [];
    return list.map((period) => ({
      period,
      view: breakdownView(period, this.today),
      detail: periodDetail(period),
    }));
  });
  protected readonly periodsHeading = computed(() => {
    const first = this.payout()?.periods[0];
    return first && daysBetween(first.start, first.end) <= 7 ? 'Por semana' : 'Por quinzena';
  });
  protected readonly cars = computed<CarBlock[]>(() =>
    (this.payout()?.cars ?? []).map((car) => ({
      car,
      lines: [
        { label: 'Aluguel recebido', value: formatBRL(car.rentCents) },
        { label: 'Despesas do carro', value: `− ${formatBRL(car.expensesCents)}` },
        { label: 'Multas por sua conta', value: `− ${formatBRL(car.ownerFinesCents)}` },
        { label: 'Taxa de administração', value: `− ${formatBRL(car.feeCents)}` },
      ],
      total: formatBRL(car.totalCents),
    })),
  );

  ngOnInit(): void {
    this.load();
  }

  protected step(delta: number): void {
    const next = shiftMonth(this.month(), delta);
    if (delta > 0 && !this.canGoForward()) return;
    if (delta < 0 && !this.canGoBack()) return;
    this.month.set(next);
    this.load();
  }

  /** Troca de mês rápida: só a última resposta conta (cancela a anterior). */
  protected load(): void {
    this.inflight?.unsubscribe();
    this.loading.set(true);
    this.error.set(false);
    this.inflight = this.api
      .payouts(this.month())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.payout.set(p);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}

function periodDetail(p: OwnerPayoutPeriod): string {
  if (p.status === 'PAID') return 'Repasse enviado';
  if (p.status === 'PARTIAL') return 'Parte já foi repassada; o resto ainda vai.';
  if (p.status === 'NOT_RECEIVED') return 'Nada recebido neste período';
  return 'A locadora ainda vai enviar';
}

/** Dias de `start` a `end`, inclusive (datas AAAA-MM-DD, sem fuso). */
function daysBetween(start: string, end: string): number {
  const ms = Date.parse(`${end.slice(0, 10)}T00:00:00Z`) - Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}
