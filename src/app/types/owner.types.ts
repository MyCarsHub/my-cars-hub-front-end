/** Proprietários e repasse (V188). CPF, CNPJ e Pix só chegam mascarados. */

import { OwnerDocumentType } from './vehicle.types';

export type OwnerFeeType = 'PERCENT' | 'FIXED_PER_CAR_PER_MONTH' | 'FIXED_PER_CAR_PER_PERIOD';
export type PayoutFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type PayoutStatus = 'PENDING' | 'PAID';
/**
 * O mês de um proprietário: PARTIAL quando só parte dos períodos dele foi repassada,
 * NOT_RECEIVED ("Sem repasse") quando nenhum período dele recebeu.
 */
export type OwnerMonthStatus = PayoutStatus | 'PARTIAL' | 'NOT_RECEIVED';

/**
 * Endereço opcional do proprietário (o contrato de terceiro o cita como LOCADOR). Cifrado no
 * backend; chega em texto, como o do motorista.
 */
export interface OwnerAddress {
  cep: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  uf: string | null;
}

export interface Owner {
  id: string;
  createdDate: string | null;
  fullName: string;
  cpfMasked: string | null;
  cnpjMasked: string | null;
  phone: string | null;
  email: string | null;
  pixKeyMasked: string | null;
  feeType: OwnerFeeType | null;
  /** PERCENT: centésimos de ponto (1500 = 15%); FIXED: centavos por carro por mês/período. */
  feeValue: number | null;
  payoutFrequency: PayoutFrequency | null;
  administratorName: string | null;
  consentAt: string | null;
  vehicleCount: number;
  /** Telefone, Pix e taxa preenchidos (o cadastro rápido deixa os três para depois). */
  complete: boolean;
  /** `null` = sem endereço cadastrado (ou backend anterior ao campo). */
  address?: OwnerAddress | null;
}

export interface OwnerVehicle {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  yearModel: number | null;
  status: string | null;
  /** Em qual documento dele o carro está; ausente no backend anterior ao campo. */
  ownerDocumentType?: OwnerDocumentType | null;
}

export interface OwnerDetail {
  owner: Owner;
  vehicles: OwnerVehicle[];
}

/** Pelo menos um entre CPF e CNPJ. Na edição `null` mantém o gravado e `''` remove; Pix vazio mantém. */
export interface OwnerRequest {
  fullName: string;
  cpf: string | null;
  cnpj: string | null;
  phone: string;
  email: string | null;
  pixKey: string | null;
  feeType: OwnerFeeType;
  feeValue: number;
  payoutFrequency: PayoutFrequency;
  administratorName: string | null;
  consent: boolean;
  /** `null`/ausente: cadastro sem endereço, edição mantém o gravado. Todo em branco limpa. */
  address: OwnerAddress | null;
}

export interface OwnerQuickRequest {
  fullName: string;
  document: string;
  consent: boolean;
}

export interface PayoutLine {
  description: string | null;
  date: string;
  cents: number;
}

export interface PayoutFine {
  description: string | null;
  date: string;
  cents: number;
  payer: 'DRIVER' | 'OWNER' | 'COMPANY' | 'PENDING';
  driverId: string | null;
  /** Nome de hoje; "Motorista removido" quando o motorista não existe mais. */
  driverName: string | null;
  deductedCents: number;
}

/**
 * Um proprietário num mês (`OwnerPayoutRowDto`, `/v1/owner-payouts` e `/v1/owners/{id}/payouts`).
 * Os valores vêm prontos do back: a tela mostra, nunca soma. `totalCents` é o que o mês soma
 * (os períodos dele somam esse total), `openCents` o que falta repassar e `periods` cada
 * período que termina no mês (no mensal, um só).
 */
export interface OwnerPayoutRow {
  ownerId: string;
  ownerName: string;
  month: string;
  carCount: number;
  totalCents: number;
  status: OwnerMonthStatus;
  paidAt: string | null;
  /** O trazido de períodos anteriores, já dentro de `totalCents`. */
  carriedFromEarlierCents: number;
  openCents: number;
  /** O que falta repassar no mês, com cada período negativo valendo zero. Ausente num back anterior. */
  toPayCents?: number;
  /** A soma do que foi marcado como pago nos períodos do mês; zero sem marca. Ausente num back anterior. */
  paidAmountCents?: number;
  periods: PeriodBreakdown[];
}

/**
 * Um período do mês (`PeriodBreakdownDto`). `carriedCents` é a parte do total que veio de
 * antes e `ownCents` o que tem data no período. Pago por uma marca posterior: PAID, total zero
 * e `paidIn*` o período que o pagou.
 */
export interface PeriodBreakdown {
  key: string;
  start: string;
  end: string;
  /** PARTIAL: repassado antes de terminar, e o que chegou depois ainda falta. */
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'NOT_RECEIVED';
  totalCents: number;
  paidOn: string | null;
  carriedCents: number;
  ownCents: number;
  paidInKey: string | null;
  paidInStart: string | null;
  paidInEnd: string | null;
  /**
   * Só no repassado antes de terminar: o que chegou depois. Negativo = não foi descontado do que se
   * pagou. Nulo nos outros; ausente num back anterior, que só marca depois que o período termina.
   */
  differenceCents?: number | null;
  /** O valor marcado como pago, com os complementos. Nulo sem marca própria; ausente num back anterior. */
  paidAmountCents?: number | null;
}

/** O mês da lista de Proprietários (`OwnerPayoutSummaryDto`), os que faltam primeiro. */
export interface OwnerPayoutSummary {
  month: string;
  pendingCents: number;
  pendingCount: number;
  paidCents: number;
  paidCount: number;
  ownerCount: number;
  owners: OwnerPayoutRow[];
  /** O que foi pago de verdade, o que falta pagar com as diferenças e a quantos. Ausentes num back anterior. */
  paidAmountCents?: number;
  toPayCents?: number;
  toPayCount?: number;
}
