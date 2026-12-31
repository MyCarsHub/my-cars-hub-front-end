/**
 * Repasse por período (semana, quinzena ou mês, a frequência de cada proprietário) e os
 * reembolsos ao proprietário (pedágio e afins). Espelha `insights/ownerpayouts/dto` do back.
 */
import { PayoutFine, PayoutFrequency, PayoutLine } from './owner.types';

/** PENDING: a repassar. NOT_RECEIVED: nada recebido, sem repasse. PAID: repasse realizado. */
export type PeriodStatus = 'PENDING' | 'NOT_RECEIVED' | 'PAID';

/** `key`: `yyyy-MM` (mensal) ou o primeiro dia `yyyy-MM-dd` (semanal e quinzenal). */
export interface PayoutPeriodRef {
  key: string;
  frequency: PayoutFrequency;
  start: string;
  end: string;
}

export interface PeriodOwnerRow {
  ownerId: string;
  ownerName: string;
  period: PayoutPeriodRef;
  carCount: number;
  /** Em aberto: só o que tem data no período. Pago: o total gravado na marca, com o que veio de antes. */
  totalCents: number;
  /** O valor a repassar (total do extrato, com o que veio de antes). Ausente em back mais antigo. */
  amountDueCents?: number;
  status: PeriodStatus;
  paidOn: string | null;
  /** Quando o repasse foi marcado no sistema (`paidOn` é o dia do Pix). */
  markedAt: string | null;
  /** Quanto veio de períodos anteriores sem repasse (já incluso em `amountDueCents`). */
  carriedFromEarlierCents: number;
  /** Ver `PeriodBreakdown.differenceCents`: a mesma diferença, na linha do período. */
  differenceCents?: number | null;
  /** Ver `PeriodBreakdown.paidAmountCents`. */
  paidAmountCents?: number | null;
  /** O dia do primeiro aluguel ainda não repassado; nulo quando não falta nada. */
  waitingSince?: string | null;
  /** O dia do lembrete deste repasse; nulo com o lembrete desligado. */
  dueOn?: string | null;
}

/** Lembrete de repasse da empresa. `daysAfterRent` é nulo enquanto ela nunca escolheu. */
export interface PayoutReminderSettings {
  enabled: boolean;
  daysAfterRent: number | null;
}

/** Um repasse cujo dia de lembrete já chegou, de qualquer frequência e período. */
export interface PayoutDue {
  ownerId: string;
  ownerName: string;
  period: PayoutPeriodRef;
  /** Falta o complemento de um período repassado antes de terminar, e não o repasse dele. */
  complement: boolean;
  receivedOn: string;
  dueOn: string;
  amountCents: number;
}

export interface PeriodSummary {
  period: PayoutPeriodRef;
  pendingCents: number;
  pendingCount: number;
  paidCents: number;
  paidCount: number;
  ownerCount: number;
  owners: PeriodOwnerRow[];
  /** O que foi pago de verdade, o que falta pagar com as diferenças e a quantos. Ausentes num back anterior. */
  paidAmountCents?: number;
  toPayCents?: number;
  toPayCount?: number;
  /** Quanto falta, e a quantos, em períodos repassados antes de terminar; fora de `pending*`. */
  complementDueCents?: number;
  complementDueCount?: number;
  /** Os dias de lembrete que já chegaram, do mais antigo; vazio com o lembrete desligado. */
  due?: PayoutDue[];
}

/** Aluguel recebido: vencimento, dia do pagamento, valor (estorno negativo) e a semana do aluguel. */
export interface StatementRentLine {
  rentalId: string;
  dueDate: string;
  paidDate: string | null;
  cents: number;
  rentalStartDate: string | null;
  weekNumber: number;
  /** Recebido num período anterior que não foi repassado: entra neste. */
  carried: boolean;
}

export type RentalBillingFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

/** Um aluguel do carro no período: locatário, início, valor por ciclo e o dia do vencimento. */
export interface StatementRental {
  rentalId: string;
  driverId: string | null;
  driverName: string | null;
  startDate: string;
  endDate: string | null;
  billingFrequency: RentalBillingFrequency;
  periodRateCents: number;
  /** `MONDAY`…`SUNDAY`, só no semanal. */
  dueWeekday: string | null;
}

export type ReimbursementKind = 'TOLL' | 'FUEL' | 'WASH' | 'PARKING' | 'OTHER';

/** Despesa reembolsada ao proprietário: soma ao repasse, sem taxa. */
export interface ReimbursementLine {
  id: string;
  kind: ReimbursementKind;
  occurredAt: string;
  description: string | null;
  plaza: string | null;
  provider: string | null;
  cents: number;
  hasAttachment: boolean;
}

export interface StatementCar {
  vehicleId: string;
  plate: string;
  brand: string | null;
  model: string | null;
  status: 'RECEIVED' | 'NOT_RECEIVED';
  rentLines: StatementRentLine[];
  /** Os aluguéis do carro no período (Locatário, Início, valor e vencimento). */
  rentals: StatementRental[];
  rentCents: number;
  feeType: string | null;
  feeValue: number | null;
  feeCents: number;
  netRentCents: number;
  reimbursements: ReimbursementLine[];
  reimbursementsCents: number;
  expenses: PayoutLine[];
  expensesCents: number;
  fines: PayoutFine[];
  ownerFinesCents: number;
  deductionsCents: number;
  totalCents: number;
  nextDueDate: string | null;
  /** Lançamentos de períodos anteriores sem recebimento, trazidos para este. */
  carriedReimbursements: ReimbursementLine[];
  carriedExpenses: PayoutLine[];
  carriedFines: PayoutFine[];
  carriedNetCents: number;
  /** Itens já repassados que mudaram ou saíram depois da marca: a diferença, + ou −. */
  adjustments: AdjustmentLine[];
  adjustmentsCents: number;
  /**
   * Dia em que o carro passou para este proprietário (nulo = sem corte): pagamentos de aluguel
   * de antes dele não entram no repasse.
   */
  ownerSince?: string | null;
}

/** "Ajuste de item já repassado": o lançamento original (`refType`/`refId`), o dia e a diferença. */
export interface AdjustmentLine {
  refType: string;
  refId: string;
  description: string | null;
  day: string;
  cents: number;
}

export interface PeriodStatement {
  ownerId: string;
  ownerName: string;
  administratorName: string | null;
  documentMasked: string | null;
  pixKeyMasked: string | null;
  period: PayoutPeriodRef;
  status: PeriodStatus;
  feeType: string | null;
  feeValue: number | null;
  rentCents: number;
  feeCents: number;
  reimbursementsCents: number;
  deductionsCents: number;
  /** Ajustes de itens já repassados (+ ou −), somados ao total. */
  adjustmentsCents: number;
  totalCents: number;
  /** A regra da taxa em uma frase, para mostrar sob a taxa. */
  feeRule: string | null;
  /** Período sem marca cujos lançamentos foram liquidados num repasse posterior. */
  settledLater: boolean;
  /** Só quando PAID. */
  paidOn: string | null;
  paidAmountCents: number | null;
  hasReceipt: boolean;
  markedAt: string | null;
  markedByName: string | null;
  cars: StatementCar[];
  /** Só no repassado antes de terminar. Ausente num back anterior, que recusa marcar antes do fim. */
  complement?: PeriodComplement | null;
}

/** O que o período vale hoje contra o que já foi repassado nele. */
export interface PeriodComplement {
  /** Positivo: falta repassar. Negativo: só se mostra, nunca é descontado do período seguinte. */
  differenceCents: number;
  canSettle: boolean;
  /** Só o que chegou depois do último repasse, por carro. */
  cars: StatementCar[];
  /** Os repasses complementares já feitos, do primeiro ao último. */
  payments: ComplementPayment[];
}

export interface ComplementPayment {
  id: string;
  totalCents: number;
  paidAmountCents: number;
  paidOn: string;
  markedAt: string | null;
  markedByName: string | null;
}

/**
 * Sem `paidOn` e `amountCents` o back usa hoje e o total calculado. `end` é o último dia do
 * período que a pessoa estava vendo e `expectedTotalCents` o total calculado que estava na tela
 * (nunca o valor digitado): se um deles mudou no meio, o back recusa (409) e nada é gravado.
 */
export interface MarkPeriodRequest {
  paidOn: string | null;
  amountCents: number | null;
  end: string;
  expectedTotalCents: number;
}

/** O que a folha de marcar mostra de um repasse: vem da linha da lista ou do extrato. */
export type PayoutToMark = Pick<
  PeriodStatement,
  'ownerId' | 'ownerName' | 'period' | 'totalCents' | 'pixKeyMasked'
>;

export interface AttachmentUrl {
  url: string;
  expiresInSeconds: number;
}

export interface Reimbursement {
  id: string;
  vehicleId: string;
  rentalId: string | null;
  driverId: string | null;
  kind: ReimbursementKind;
  occurredAt: string;
  description: string | null;
  plaza: string | null;
  provider: string | null;
  amountCents: number;
  hasAttachment: boolean;
  createdDate: string | null;
  /** Já entrou num repasse marcado: não edita nem exclui. */
  settled: boolean;
}

export interface ReimbursementRequest {
  vehicleId: string;
  kind: ReimbursementKind;
  /** `yyyy-MM-ddTHH:mm:ss`, hora de São Paulo. */
  occurredAt: string;
  description: string;
  plaza: string | null;
  provider: string | null;
  amountCents: number;
}
