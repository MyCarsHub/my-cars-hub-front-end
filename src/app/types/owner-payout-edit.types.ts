/**
 * Repasse editável: datas do período, "conta desde" de cada carro, edição do repasse já marcado e
 * a trilha de quem mudou. Só a empresa vê (nunca a área do proprietário).
 */
import { PayoutPeriodRef, PeriodStatus } from './owner-period.types';

/** Aluguel recebido antes do dia em que o carro passou a contar para o proprietário. */
export interface LeftOutCar {
  vehicleId: string;
  plate: string;
  model: string | null;
  since: string;
  payments: number;
  totalCents: number;
}

export interface LeftOut {
  payments: number;
  totalCents: number;
  cars: LeftOutCar[];
}

export type PayoutChangeKind = 'MARKED' | 'EDITED' | 'UNMARKED' | 'RECEIPT' | 'DATES' | 'CAR_SINCE'
  | 'COMPLEMENT' | 'COMPLEMENT_UNDONE';
export type PayoutChangeFieldName = 'amountCents' | 'paidOn' | 'receipt' | 'start' | 'end' | 'since';

/** Valores em texto: centavos, dia `yyyy-MM-dd` ou nome do arquivo. Nulo = não existia. */
export interface PayoutChangeField {
  name: PayoutChangeFieldName;
  from: string | null;
  to: string | null;
}

export interface PayoutChange {
  kind: PayoutChangeKind;
  at: string;
  byName: string | null;
  byRole: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  vehicleId: string | null;
  plate: string | null;
  fields: PayoutChangeField[];
}

export interface PayoutReceiptInfo {
  name: string | null;
  contentType: string | null;
  attachedAt: string | null;
}

/** O que fica ao lado do extrato. Nulos no período já repassado. */
export interface PayoutDetails {
  period: PayoutPeriodRef;
  datesChosen: boolean;
  suggested: PayoutPeriodRef | null;
  nextStart: string | null;
  markFrom: string | null;
  leftOut: LeftOut | null;
  receipt: PayoutReceiptInfo | null;
  changes: PayoutChange[];
}

export interface PayoutDates {
  start: string;
  end: string;
}

export interface PayoutDatesPreview {
  period: PayoutPeriodRef;
  suggested: PayoutPeriodRef;
  /** `false`: são as datas sugeridas. */
  chosen: boolean;
  status: PeriodStatus;
  totalCents: number;
  previousTotalCents: number;
  rentCents: number;
  feeCents: number;
  feeType: string | null;
  feeValue: number | null;
  nextStart: string;
  markFrom: string;
  leftOut: LeftOut;
}

export interface PayoutDays {
  paid: PayoutPeriodRef[];
  rentDays: { day: string; cents: number }[];
}

export interface CarSince {
  vehicleId: string;
  plate: string;
  brand: string | null;
  model: string | null;
  /** Nulo = desde o início. */
  since: string | null;
  /** Primeiro dia possível quando outro proprietário já recebeu por este carro. */
  earliestSince: string | null;
  firstRentalStart: string | null;
  leftOutPayments: number;
  leftOutCents: number;
  rentDays: string[];
  lastChange: PayoutChange | null;
}

export interface CarSincePreview {
  vehicleId: string;
  since: string | null;
  period: PayoutPeriodRef;
  totalCents: number;
  previousTotalCents: number;
  /** Aluguel antes da taxa que entra (+) ou sai (−). */
  weeks: { start: string; end: string; cents: number; inThisPayout: boolean }[];
  leftOut: LeftOut;
}

/** Campo ausente fica como está. */
export interface EditPayoutRequest {
  paidOn?: string;
  amountCents?: number;
}
