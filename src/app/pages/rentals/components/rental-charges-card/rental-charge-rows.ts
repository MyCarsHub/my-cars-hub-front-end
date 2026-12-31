import { StatusChipTone } from '../../../../components/core/status-chip/status-chip';
import { TrackState } from '../../../../components/core/track-step/track-step';
import {
  RentalBillingFrequency,
  RentalChargeDto,
  chargeStatusInfo,
  effectiveChargeStatus,
} from '../../../../types/rental.types';
import { brDate, brDayMonth, periodWordPlural } from '../../charges-flex/charges-flex';
import { formatPaidAt } from '../../rental-format';
import { daysBetween } from '../rental-period-card/rental-period';

/** Where the money came in: through Asaas or outside it. Null while nothing says which. */
export type ChargeOrigin = 'asaas' | 'outside' | null;

export interface ChargeRow {
  readonly mark: TrackState;
  /** "Paga em 07/10, 09:31", "Venceu em 06/12", "Vence em 27/12". */
  readonly line: string;
  readonly origin: ChargeOrigin;
  /** "Há 15 dias", only on a late charge. */
  readonly late: string | null;
  readonly chip: {
    readonly label: string;
    readonly tone: StatusChipTone;
    readonly color: string | null;
  };
}

/** One piece of the strip: `grow` periods in a row in the same state. */
export interface StripPart {
  readonly state: 'done' | 'late' | 'todo';
  readonly grow: number;
}

/** Above this the strip draws each run of equal periods as one bar: 3px gaps would eat the card. */
const STRIP_MAX_BLOCKS = 40;

const WOMANLY: ReadonlySet<RentalBillingFrequency> = new Set<RentalBillingFrequency>(['WEEKLY']);

/** The phone puts the chip beside the date: two digits of the year are what fits next to it. */
function shortYear(date: string): string {
  return date.replace(/\/\d{2}(\d{2})\b/, '/$1');
}

/** "27/12" in the year of `today`, "03/01/27" in another one. */
function dayLabel(iso: string, today: string): string {
  return iso.slice(0, 4) === today.slice(0, 4) ? brDayMonth(iso) : shortYear(brDate(iso));
}

/** "07/10, 09:31" (or only the day, when nobody informed the hour). */
function paidLabel(paidAt: string, today: string): string {
  const full = formatPaidAt(paidAt);
  return shortYear(full.replace(`/${today.slice(0, 4)}`, ''));
}

/**
 * Who received a PAID charge. The server says "outside" by its flag or by the person who settled
 * it; a charge that lives in the gateway and has neither was paid there.
 */
export function chargeOrigin(charge: RentalChargeDto): ChargeOrigin {
  if (charge.status !== 'PAID') return null;
  if (charge.receivedOutside || charge.settledBy || !charge.externalId) return 'outside';
  return 'asaas';
}

/** Out of the list of what is owed on that day: it "was due", it is not late. */
const CLOSED_UNPAID: ReadonlySet<string> = new Set(['CANCELED', 'RENEGOTIATED', 'LOSS']);

function dateLine(charge: RentalChargeDto, today: string): string {
  if (charge.status === 'PAID') {
    return charge.paidAt ? `Paga em ${paidLabel(charge.paidAt, today)}` : 'Paga';
  }
  if (charge.status === 'REFUNDED' && charge.refundedAt) {
    return `Reembolsada em ${paidLabel(charge.refundedAt, today)}`;
  }
  if (!charge.dueDate) return 'Sem vencimento';
  const day = dayLabel(charge.dueDate, today);
  if (CLOSED_UNPAID.has(charge.status)) return `Vencia em ${day}`;
  return `${charge.dueDate < today ? 'Venceu' : 'Vence'} em ${day}`;
}

/** Pure: one charge as its row tells it on the day `today` (yyyy-MM-dd). No sum, no money. */
export function chargeRow(charge: RentalChargeDto, today: string): ChargeRow {
  const status = effectiveChargeStatus(charge, today);
  const info = chargeStatusInfo(charge, today);
  const late = status === 'PAST_DUE' && !!charge.dueDate ? daysBetween(charge.dueDate, today) : 0;
  const chip = (): ChargeRow['chip'] => {
    if (status === 'PAID') return PAID_CHIP;
    if (status === 'PENDING') return { label: info.label, tone: 'neutral', color: null };
    if (status === 'PAST_DUE' || status === 'FAILED') {
      return { label: info.label, tone: 'red', color: null };
    }
    // An answer of "Resolver parcela" closed it: quiet, as the drawing has it.
    const quiet = status === 'LOSS' || !!charge.resolution;
    return { label: info.label, tone: 'neutral', color: quiet ? null : info.chip };
  };
  const mark: TrackState =
    status === 'PAID' ? 'done' : status === 'PAST_DUE' || status === 'FAILED' ? 'late' : 'todo';
  return {
    mark,
    line: dateLine(charge, today),
    origin: chargeOrigin(charge),
    late: late > 0 ? `Há ${late} ${late === 1 ? 'dia' : 'dias'}` : null,
    chip: chip(),
  };
}

const PAID_CHIP: ChargeRow['chip'] = { label: 'Paga', tone: 'green', color: null };

/** The deposit received outside Asaas, even when an old charge of it still says otherwise. */
export function receivedOutsideRow(row: ChargeRow | null): ChargeRow {
  const line = row?.origin ? row.line : 'Recebida';
  return { mark: 'done', line, origin: 'outside', late: null, chip: PAID_CHIP };
}

/** The deposit agreed in the rental that has no charge: `label` is what the page says of it. */
export function depositPlanRow(label: string, outside: boolean): ChargeRow {
  if (outside) return receivedOutsideRow(null);
  return {
    mark: 'todo',
    line: 'Ainda não cobrada',
    origin: null,
    late: null,
    chip: { label, tone: 'neutral', color: null },
  };
}

/** What the circle of a row says: the number of the period, or a letter for what is not one. */
export function chargeBadge(charge: RentalChargeDto, index: number): string {
  if (charge.kind === 'CAUCAO') return 'C';
  // FEAT-0573: an instalment of an agreement stays out of the numbers of the periods.
  if (charge.kind === 'AGREEMENT') return 'Ac';
  if (charge.kind === 'OVERDUE_FEE') return 'M';
  if (charge.kind === 'ADJUSTMENT') return 'A';
  return String((charge.periodIndex ?? index) + 1);
}

/**
 * Units of the progress. FEAT-0573: the progress counts PERIODS, not rows. The instalments of a
 * period are one unit (paid when all are paid) and the instalments of an agreement stay out. With
 * no plan and no agreement, each row is one unit.
 */
export function progressUnits(charges: readonly RentalChargeDto[]): RentalChargeDto[][] {
  const units = new Map<string, RentalChargeDto[]>();
  for (const c of charges) {
    if (c.kind === 'AGREEMENT') continue;
    const key =
      (c.instalmentCount ?? 1) > 1 && c.periodIndex != null ? `P${c.periodIndex}` : `C${c.id}`;
    units.set(key, [...(units.get(key) ?? []), c]);
  }
  return [...units.values()];
}

/** The strip under the title: one block per period, in the order of the list. */
export function chargeStrip(
  units: readonly (readonly RentalChargeDto[])[],
  today: string,
): StripPart[] {
  const states = units.map((unit): StripPart['state'] => {
    if (unit.every((c) => c.status === 'PAID')) return 'done';
    return unit.some((c) => effectiveChargeStatus(c, today) === 'PAST_DUE') ? 'late' : 'todo';
  });
  if (states.length <= STRIP_MAX_BLOCKS) return states.map((state) => ({ state, grow: 1 }));
  const runs: StripPart[] = [];
  for (const state of states) {
    const last = runs.at(-1);
    if (last?.state === state) runs[runs.length - 1] = { state, grow: last.grow + 1 };
    else runs.push({ state, grow: 1 });
  }
  return runs;
}

/** "8 de 14 semanas pagas", "1 de 30 dias pagos". */
export function paidSummary(
  paid: number,
  total: number,
  frequency: RentalBillingFrequency | null,
): string {
  const word = frequency && WOMANLY.has(frequency) ? 'pagas' : 'pagos';
  return `${paid} de ${total} ${periodWordPlural(frequency)} ${word}`;
}

/** "Ver todas as 29 semanas", "Ver todos os 30 dias". */
export function showAllLabel(total: number, frequency: RentalBillingFrequency | null): string {
  const all = frequency && WOMANLY.has(frequency) ? 'todas as' : 'todos os';
  return `Ver ${all} ${total} ${periodWordPlural(frequency)}`;
}
