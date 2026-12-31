import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  ReimbursementItem,
  ReimbursementList,
} from '../../../components/owner-payouts/reimbursement-list';
import { VehicleThumb, type VehicleThumbSource } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { PlatePipe } from '../../../pipes/plate.pipe';
import { UiNext } from '../../../services/ui-next.service';
import { formatBRL } from '../../../types/dashboard.types';
import { PayoutFine, PayoutLine } from '../../../types/owner.types';
import { AdjustmentLine, ReimbursementLine, StatementCar, StatementRental } from '../../../types/owner-period.types';
import { fineLine, fullDate, shortDate } from '../../../utils/owners-view';
import { feeShort, rentalTerms, rentWeekLabel } from '../../../utils/payout-periods';
import { ownerSinceLine } from '../../../utils/period-breakdown';

/** O lançamento original de um ajuste (`owner_payout_items.item_type`). */
const ADJUSTMENT_ITEM: Record<string, string> = {
  RENT_PAYMENT: 'Aluguel já repassado',
  RENT_REFUND: 'Estorno de aluguel já repassado',
  REIMBURSEMENT: 'Reembolso já repassado',
  FINE: 'Multa já repassada',
  MAINTENANCE: 'Manutenção já repassada',
  EXPENSE: 'Despesa já repassada',
};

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
 * Um carro no extrato, na ordem da prestação de contas: o carro e o contrato (locatário, início,
 * valor e vencimento), o aluguel da
 * semana menos a taxa (= a repassar), as despesas reembolsadas (+, sem taxa) e os descontos.
 * Lançamentos de períodos sem recebimento chegam aqui como "De períodos anteriores".
 */
@Component({
  selector: 'app-statement-car',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlatePipe, StatusChip, ReimbursementList, VehicleThumb],
  host: { class: 'block' },
  template: `
    @let c = car();
    <section class="rounded-2xl bg-surface p-5 lg:p-7 flex flex-col gap-6 statement-block" [attr.aria-label]="'Carro ' + c.plate">
      <header class="flex flex-wrap next:flex-nowrap items-start justify-between gap-3">
        <app-vehicle-thumb class="hidden! next:grid! h-16! w-21! shrink-0 rounded-2xl!" [vehicle]="picture() ?? { model: c.model }" />
        <div class="min-w-0 next:flex-1">
          <p class="text-xs next:hidden font-semibold uppercase tracking-[0.08em] text-fg-subtle">Veículo</p>
          <p class="hidden next:block text-base font-semibold text-fg">{{ c.plate | plate }}</p>
          <h3 class="mt-1 next:mt-0.5 text-lg next:text-sm font-semibold next:font-normal text-fg next:text-fg-muted text-balance">{{ title() }}</h3>
          <p class="mt-0.5 next:hidden text-sm font-mono tracking-wider text-fg-soft" data-car-plate>{{ c.plate }}</p>
        </div>
        <p class="hidden next:block text-right text-sm text-fg-muted" data-car-hero-total>
          Repasse<span class="mt-0.5 block text-lg font-medium text-fg tabular-nums whitespace-nowrap">{{ money(c.totalCents) }}</span>
        </p>
        @if (c.status === 'NOT_RECEIVED') {
          <app-status-chip tone="neutral" size="sm" data-car-chip>Sem aluguel</app-status-chip>
        }
      </header>

      @if (c.rentals.length > 0 || c.nextDueDate) {
        <div class="flex flex-col gap-4">
          @for (r of c.rentals; track r.rentalId) {
            <dl class="grid grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,2fr)] next:md:grid-cols-4 next:gap-x-4 gap-x-6 gap-y-4 text-sm next:text-base" data-rental>
              <div class="min-w-0">
                <dt class="text-fg-subtle next:text-sm"><span class="next:hidden">Locatário</span><span class="hidden next:inline">Motorista</span></dt>
                <dd class="mt-0.5 font-medium text-fg break-words" data-rental-driver>{{ r.driverName || 'Motorista removido' }}</dd>
              </div>
              <div>
                <dt class="text-fg-subtle next:text-sm">Início</dt>
                <dd class="mt-0.5 font-medium text-fg tabular-nums" data-rental-start>{{ date(r.startDate) }}</dd>
              </div>
              <div class="col-span-2 next:col-span-1 lg:col-span-1">
                <dt class="text-fg-subtle next:text-sm">Aluguel</dt>
                <dd class="mt-0.5 font-medium text-fg tabular-nums text-pretty" data-rental-terms>{{ next() && c.nextDueDate ? rate(r) : terms(r) }}</dd>
              </div>
              @if (c.nextDueDate && $first) {
                <div class="hidden next:block" data-next-due>
                  <dt class="text-sm text-fg-subtle">Próxima semana</dt>
                  <dd class="mt-0.5 font-medium text-fg tabular-nums">{{ date(c.nextDueDate) }}</dd>
                </div>
              }
            </dl>
          }
          @if (c.nextDueDate) {
            <p class="text-sm text-fg-soft" [class.next:hidden]="c.rentals.length > 0"><span class="next:hidden">Próximo vencimento</span><span class="hidden next:inline">Próxima semana vence em</span>&ngsp;<span class="font-medium text-fg tabular-nums">{{ date(c.nextDueDate) }}</span></p>
          }
        </div>
      }

      @if (floor(); as line) {
        <p class="text-sm text-fg-soft text-pretty" data-owner-since>{{ line }}</p>
      }

      <div class="flex flex-col gap-1">
        <h4 class="text-sm next:text-base font-semibold text-fg mb-1"><span class="next:hidden">Aluguel</span><span class="hidden next:inline">Aluguel recebido</span></h4>
        @for (r of rentNow(); track $index) {
          <div class="flex items-baseline justify-between gap-4 py-1" data-rent-line>
            <span class="min-w-0 text-sm next:text-base text-fg-soft">
              @if (r.weekNumber > 0) {<span class="next:hidden">Aluguel da {{ week(r) }}</span><span class="hidden next:inline">Semana {{ r.weekNumber }}</span>} @else {Aluguel da {{ week(r) }}}
              <span class="block text-xs next:text-sm text-fg-subtle"><span class="next:hidden">vencimento</span><span class="hidden next:inline">Venceu em</span> {{ short(r.dueDate) }}@if (r.paidDate) {<span class="next:hidden"> · </span><span class="hidden next:inline">, </span><span class="next:hidden">pago</span><span class="hidden next:inline">paga em</span> {{ short(r.paidDate) }}}</span>
            </span>
            <span class="text-sm next:text-base font-medium text-fg tabular-nums whitespace-nowrap">{{ money(r.cents) }}</span>
          </div>
        } @empty {
          @if (rentCarried().length === 0) {
            <p class="text-sm next:text-base text-fg-muted py-1" [attr.data-settled-later]="settledLater() ? '' : null">{{ settledLater() ? 'Itens incluídos em repasse posterior.' : 'Nenhum aluguel recebido neste período.' }}</p>
          }
        }
        @if (rentCarried().length > 0) {
          <p class="mt-2 text-xs next:text-sm font-semibold uppercase next:normal-case tracking-[0.08em] next:tracking-normal text-fg-subtle">De períodos anteriores</p>
          @for (r of rentCarried(); track $index) {
            <div class="flex items-baseline justify-between gap-4 py-1" data-rent-line data-rent-carried>
              <span class="min-w-0 text-sm next:text-base text-fg-soft">
                @if (r.weekNumber > 0) {<span class="next:hidden">Aluguel da {{ week(r) }}</span><span class="hidden next:inline">Semana {{ r.weekNumber }}</span>} @else {Aluguel da {{ week(r) }}}
                <span class="block text-xs next:text-sm text-fg-subtle"><span class="next:hidden">vencimento</span><span class="hidden next:inline">Venceu em</span> {{ short(r.dueDate) }}@if (r.paidDate) {<span class="next:hidden"> · </span><span class="hidden next:inline">, </span><span class="next:hidden">pago</span><span class="hidden next:inline">paga em</span> {{ short(r.paidDate) }}}</span>
              </span>
              <span class="text-sm next:text-base font-medium text-fg tabular-nums whitespace-nowrap">{{ money(r.cents) }}</span>
            </div>
          }
        }
        <div class="flex items-baseline justify-between gap-4 py-1" data-fee-line>
          <span class="min-w-0 text-sm next:text-base text-fg-soft">
            Taxa de administração<span class="next:hidden"> ({{ fee() }})</span>
            <span class="hidden next:block text-sm text-fg-subtle">{{ feeDetail() }}</span>
            @if (c.rentCents === 0 && c.feeCents !== 0) {
              <span class="block text-xs next:text-sm text-fg-subtle" data-fee-no-rent>taxa fixa, cobrada mesmo sem aluguel no período</span>
            }
          </span>
          <span class="text-sm next:text-base font-medium text-fg tabular-nums whitespace-nowrap">− {{ money(c.feeCents) }}</span>
        </div>
        <div class="flex items-baseline justify-between gap-4 pt-2" data-net-line>
          <span class="text-sm next:text-base font-semibold text-fg">Aluguel a repassar</span>
          <span class="text-base font-semibold text-fg tabular-nums whitespace-nowrap">{{ money(c.netRentCents) }}</span>
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between gap-3 next:max-sm:gap-1">
          <h4 class="text-sm next:text-base font-semibold text-fg"><span class="next:hidden">Despesas reembolsadas <span class="font-normal text-fg-subtle">· sem taxa</span></span><span class="hidden next:inline">Reembolsos ao proprietário<span class="max-sm:hidden font-normal text-fg-subtle">, sem taxa</span></span></h4>
          @if (!locked()) {
            <button
              type="button"
              data-car-add-reimbursement
              (click)="add.emit(c.vehicleId)"
              class="press no-print min-h-11 -mr-2 px-3 rounded-xl text-sm next:text-base font-semibold text-primary-700 dark:text-primary-400 next:text-fg!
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
          <app-reimbursement-list [class]="next() ? '' : '-mx-3'" [paper]="paper()" [items]="current()" [locked]="locked()" (edit)="edit.emit($event)" (remove)="remove.emit($event)" />
        } @else if (carried().length === 0) {
          <p class="text-sm next:text-base text-fg-muted">{{ settledLater() ? 'Itens incluídos em repasse posterior.' : next() ? 'Nenhum neste período.' : 'Nenhuma despesa reembolsada neste período.' }}</p>
        }
        @if (carried().length > 0) {
          <p class="mt-2 text-xs next:hidden font-semibold uppercase tracking-[0.08em] text-fg-subtle">De períodos anteriores</p>
          <app-reimbursement-list
            [class]="next() ? '' : '-mx-3'"
            [paper]="paper()"
            note="período anterior"
            label="Reembolsos de períodos anteriores"
            [items]="carried()"
            [locked]="locked()"
            (edit)="edit.emit($event)"
            (remove)="remove.emit($event)"
          />
        }
        @if (c.reimbursementsCents > 0) {
          <div class="flex items-baseline justify-between gap-4 pt-1" data-reimbursements-total>
            <span class="text-sm next:text-base font-semibold text-fg">Total reembolsado</span>
            <span class="text-base font-semibold text-fg tabular-nums whitespace-nowrap">+ {{ money(c.reimbursementsCents) }}</span>
          </div>
        }
      </div>

      @if (deductions().length > 0) {
        <div class="flex flex-col gap-1" data-deductions>
          <h4 class="text-sm next:text-base font-semibold text-fg mb-1">Descontos</h4>
          @for (d of deductions(); track $index) {
            <div class="flex items-baseline justify-between gap-4 py-1">
              <span class="min-w-0 text-sm next:text-base text-fg-soft">{{ d.title }}<span class="block text-xs next:text-sm text-fg-subtle">{{ next() ? commas(d.detail) : d.detail }}</span></span>
              <span class="text-sm next:text-base font-medium text-fg tabular-nums whitespace-nowrap" [class.next:text-fg-muted]="d.cents <= 0">{{ d.cents > 0 ? '− ' + money(d.cents) : next() ? 'Sem desconto' : 'sem desconto' }}</span>
            </div>
          }
        </div>
      } @else {
        <div class="hidden next:block">
          <h4 class="text-base font-semibold text-fg mb-1">Descontos</h4>
          <p class="text-base text-fg-muted">Nenhum neste período.</p>
        </div>
      }

      @if (c.adjustments.length > 0) {
        <div class="flex flex-col gap-1" data-adjustments>
          <h4 class="text-sm next:text-base font-semibold text-fg mb-1">Ajustes de itens já repassados</h4>
          @for (a of c.adjustments; track a.refId + a.day) {
            <div class="flex items-baseline justify-between gap-4 py-1" data-adjustment>
              <span class="min-w-0 text-sm next:text-base text-fg-soft">{{ adjustmentTitle(a) }}<span class="block text-xs next:text-sm text-fg-subtle">{{ short(a.day) }}{{ next() ? ', ' : ' · ' }}item já repassado que mudou depois da marca</span></span>
              <span class="text-sm next:text-base font-medium text-fg tabular-nums whitespace-nowrap">{{ a.cents < 0 ? '−' : '+' }} {{ money(abs(a.cents)) }}</span>
            </div>
          }
        </div>
      }

      @if (c.carriedNetCents !== 0) {
        <p class="text-xs next:text-sm text-fg-subtle text-pretty" data-carried-net>
          De períodos anteriores sem aluguel recebido: {{ c.carriedNetCents > 0 ? '+' : '−' }} {{ money(abs(c.carriedNetCents)) }} neste total.
        </p>
      }

      @if (showTotal()) {
        <div class="flex items-baseline justify-between gap-4 rounded-xl bg-surface-sunken dark:bg-canvas px-4 py-3 next:hidden" data-car-total>
          <span class="text-sm next:text-base font-semibold text-fg">Repasse deste carro</span>
          <span class="text-base font-bold text-fg tabular-nums">{{ money(c.totalCents) }}</span>
        </div>
      }
    </section>
  `,
})
export class StatementCarSection {
  private readonly uiNext = inject(UiNext).on;
  /** Na folha impressa o desenho e as palavras são os de hoje. */
  readonly paper = input(false);
  protected readonly next = computed(() => this.uiNext() && !this.paper());
  readonly car = input.required<StatementCar>();
  /** O período do extrato: o corte do proprietário (`ownerSince`) só aparece se cair dentro dele. */
  readonly period = input<{ start: string; end: string } | null>(null);
  /** Período repassado: reembolsos travados. */
  readonly locked = input(false);
  /** Com mais de um carro, cada um mostra o próprio total. */
  readonly showTotal = input(false);
  /** Período passado, sem marca e vazio: os itens foram liquidados num repasse posterior. */
  readonly settledLater = input(false);
  /** A foto do carro (visual novo). */
  readonly picture = input<VehicleThumbSource | null>(null);
  readonly add = output<string>();
  readonly edit = output<ReimbursementItem>();
  readonly remove = output<ReimbursementItem>();

  protected readonly title = computed(() => {
    const c = this.car();
    return [c.brand, c.model].filter(Boolean).join(' ') || 'Veículo';
  });
  protected readonly floor = computed(() => {
    const p = this.period();
    return p ? ownerSinceLine(this.car().ownerSince, p) : null;
  });
  protected readonly rentNow = computed(() => this.car().rentLines.filter((r) => !r.carried));
  protected readonly rentCarried = computed(() => this.car().rentLines.filter((r) => r.carried));
  protected readonly fee = computed(() => feeShort(this.car().feeType, this.car().feeValue));
  protected readonly feeDetail = computed(() =>
    this.car().feeType === 'PERCENT' ? `${this.fee()} do aluguel` : this.fee(),
  );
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

  protected adjustmentTitle(a: AdjustmentLine): string {
    return ADJUSTMENT_ITEM[a.refType] ?? 'Lançamento já repassado';
  }

  protected commas(text: string): string {
    return text.replaceAll(' · ', ', ');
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

  protected readonly week = rentWeekLabel;
  protected readonly terms = rentalTerms;
  /** Com a próxima semana ao lado, o dia do vencimento não repete. */
  protected rate(r: StatementRental): string {
    return rentalTerms({ ...r, dueWeekday: null });
  }
}
