import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  input,
  linkedSignal,
} from '@angular/core';

import { Button } from '../../../../components/core/button/button';
import { Icon } from '../../../../components/core/icon/icon';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { TrackMark } from '../../../../components/core/track-step/track-step';
import { injectRentalInvoicesEnabled } from '../../../../services/rental-invoices-gate';
import {
  RentalBillingFrequency,
  RentalChargeDto,
  RentalStatus,
} from '../../../../types/rental.types';
import { formatCurrency } from '../../rental-format';
import {
  ChargeRow,
  chargeBadge,
  chargeRow,
  chargeStrip,
  depositPlanRow,
  paidSummary,
  progressUnits,
  receivedOutsideRow,
  showAllLabel,
} from './rental-charge-rows';

/** What the page gives to its menu and to its notes: the charge and the name of its row. */
export interface ChargeSlotContext {
  $implicit: RentalChargeDto;
  name: string;
}

/** The deposit agreed in the rental that has no charge yet. */
export interface DepositPlan {
  readonly amount: number;
  /** "Pendente", "Não gerada" or "Recebida por fora". */
  readonly label: string;
}

interface Row extends ChargeRow {
  readonly id: string;
  /** Null on the deposit that has no charge: its actions are the ones of `depositMenu`. */
  readonly charge: RentalChargeDto | null;
  readonly name: string;
  readonly badge: string;
  readonly amount: number;
  readonly original: number | null;
}

/** A reserved rental shows the first periods and opens the rest on request. */
const RESERVED_ROWS = 4;

/**
 * "Caução e cobranças" of the new look: the deposit first, then every charge, with how each one
 * came in. The actions, their guards and their notes stay in the page (`menu`, `notes`,
 * `depositNotes`): nothing here talks to the server or sums money.
 */
@Component({
  selector: 'app-rental-charges-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, NgTemplateOutlet, PageCard, StatusChip, TrackMark],
  host: { class: 'block' },
  templateUrl: './rental-charges-card.html',
})
export class RentalChargesCard {
  /** The charges of the periods, in the order of the page. */
  readonly charges = input.required<readonly RentalChargeDto[]>();
  readonly deposit = input<readonly RentalChargeDto[]>([]);
  /** Only when the deposit was agreed and has no charge. */
  readonly depositPlan = input<DepositPlan | null>(null);
  /** The deposit came in outside Asaas, whatever its charge says. */
  readonly depositOutside = input(false);
  readonly status = input.required<RentalStatus>();
  readonly frequency = input<RentalBillingFrequency | null>(null);
  readonly paidCount = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly overdueCount = input(0);
  readonly today = input.required<string>();
  /** The short name of a charge, the same one of the sheets. */
  readonly nameOf = input.required<(charge: RentalChargeDto) => string>();
  /** The full price next to a discount, or null. */
  readonly originalOf = input.required<(charge: RentalChargeDto) => number | null>();

  readonly menu = input.required<TemplateRef<ChargeSlotContext>>();
  readonly notes = input.required<TemplateRef<ChargeSlotContext>>();
  readonly depositMenu = input<TemplateRef<unknown> | null>(null);
  readonly depositNotes = input<TemplateRef<unknown> | null>(null);

  protected readonly formatCurrency = formatCurrency;
  private readonly invoicesOn = injectRentalInvoicesEnabled();

  /** "Nota 14 emitida". */
  protected issuedNote(charge: RentalChargeDto | null): string | null {
    const invoice = charge?.invoice;
    return this.invoicesOn() && invoice?.status === 'ISSUED'
      ? `Nota ${invoice.noteNumber} emitida`
      : null;
  }

  protected readonly summary = computed(() => {
    if (this.totalCount() > 0) {
      return paidSummary(this.paidCount(), this.totalCount(), this.frequency());
    }
    return this.status() === 'RESERVED'
      ? 'Nenhuma cobrança enviada ainda. Elas saem quando o aluguel começar.'
      : 'Nenhuma cobrança gerada ainda.';
  });
  protected readonly strip = computed(() =>
    chargeStrip(progressUnits(this.charges()), this.today()),
  );
  protected readonly overdueLabel = computed(() => {
    const n = this.overdueCount();
    return n > 0 ? `${n} ${n === 1 ? 'atrasada' : 'atrasadas'}` : null;
  });

  private readonly depositRows = computed<Row[]>(() => {
    const plan = this.depositPlan();
    if (plan) {
      return [
        {
          ...depositPlanRow(plan.label, this.depositOutside()),
          id: 'deposit-plan',
          charge: null,
          name: 'Caução',
          badge: 'C',
          amount: plan.amount,
          original: null,
        },
      ];
    }
    return this.deposit().map((charge) => {
      const row = this.rowOf(charge, 0);
      return this.depositOutside() ? { ...row, ...receivedOutsideRow(row) } : row;
    });
  });
  private readonly chargeRows = computed<Row[]>(() =>
    this.charges().map((charge, i) => this.rowOf(charge, i)),
  );

  /** Closed again when the rental changes state. */
  protected readonly showAll = linkedSignal<RentalStatus, boolean>({
    source: this.status,
    computation: () => false,
  });
  protected readonly hidden = computed(
    () =>
      !this.showAll() &&
      this.status() === 'RESERVED' &&
      this.chargeRows().length > RESERVED_ROWS + 1,
  );
  protected readonly rows = computed<Row[]>(() => [
    ...this.depositRows(),
    ...(this.hidden() ? this.chargeRows().slice(0, RESERVED_ROWS) : this.chargeRows()),
  ]);
  protected readonly showAllLabel = computed(() =>
    showAllLabel(this.totalCount(), this.frequency()),
  );

  private rowOf(charge: RentalChargeDto, index: number): Row {
    return {
      ...chargeRow(charge, this.today()),
      id: charge.id,
      charge,
      badge: chargeBadge(charge, index),
      name: this.nameOf()(charge),
      amount: charge.amount,
      original: this.originalOf()(charge),
    };
  }
}
