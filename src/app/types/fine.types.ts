export type FineStatus = 'PENDING' | 'PAID' | 'CONTESTED' | 'CANCELED';
export type FineSeverity = 'LEVE' | 'MEDIA' | 'GRAVE' | 'GRAVISSIMA';

/**
 * V187 — `MANUAL` ou o id do provedor que trouxe a multa (ex.: `DIRECTD`). String aberta:
 * um provedor novo não pode quebrar a tela.
 */
export type FineSource = 'MANUAL' | (string & {});

/** Filtro de origem do `GET /v1/fines`: `MANUAL`, `AUTO` (qualquer provedor) ou o id exato. */
export type FineSourceFilter = 'MANUAL' | 'AUTO' | (string & {});

/** FEAT-0592 — o aluguel ligado à multa, o bastante para abrir o aluguel e o motorista. */
export interface FineRentalSummary {
  id: string;
  driverId: string | null;
  status: string;
  /** ISO date */
  startDate: string;
  /** ISO date */
  endDate: string;
}

/** Campos da origem (V187) e do aluguel (V191), comuns à lista e ao detalhe. */
export interface FineLinkedFields {
  /** Ausente em resposta antiga = MANUAL. */
  source?: FineSource | null;
  autoNumber?: string | null;
  issuingAgency?: string | null;
  externalStatus?: string | null;
  /** ISO date-time */
  lastSyncedAt?: string | null;
  /** Nulo = nenhum aluguel com o carro na data, ou mais de um (ambíguo). */
  rentalId?: string | null;
  rental?: FineRentalSummary | null;
  /**
   * FEAT-0657 — "Quem assume a multa" ainda sem resposta. Só multa NOVA achada pela busca com
   * aluguel na data nasce pendente; ausente em resposta antiga = decidida.
   */
  responsibilityPending?: boolean;
}

/**
 * FEAT-0657 — a cobrança avulsa ao motorista ligada à multa: um ajuste (V141), Pix na conta
 * Asaas da locadora. `status` é o do ajuste; `pixUrl` só vem enquanto dá para pagar.
 */
export interface FineDriverCharge {
  id: string;
  status: string;
  amountCents: number;
  /** ISO date */
  dueDate: string;
  pixUrl?: string | null;
}

/** FEAT-0657 — `PUT /v1/fines/{id}/responsibility`. `charge` só com `DRIVER`. */
export interface DecideFineResponsibilityRequest {
  paidBy: ExpensePaidBy;
  charge?: {
    amountCents: number;
    /** ISO date */
    dueDate: string;
  };
}

export type FineRentalMatch = 'SINGLE' | 'AMBIGUOUS' | 'NONE';

/** FEAT-0592 — `GET /v1/fines/rental-suggestion`: quem estava com o carro no instante. */
export interface FineRentalSuggestion {
  match: FineRentalMatch;
  /** Só em SINGLE. */
  rentalId: string | null;
  /** O motorista quando todos os aluguéis do instante são dele; senão nulo. */
  driverId: string | null;
  candidates: FineRentalSummary[];
}

import { ExpensePaidBy } from './expense-paid-by.types';
import type { FineAppeal, FineTimelineEvent } from './fine-appeal.types';
import {
  FINE_SEVERITY_FILTER_OPTIONS,
  FINE_STATUS_FILTER_OPTIONS,
} from '../utils/status-maps';

/**
 * @deprecated Import `FINE_STATUS_FILTER_OPTIONS` from
 * `utils/status-maps.ts` instead. Kept as a re-export to avoid breaking
 * existing consumers.
 */
export const FINE_STATUS_OPTIONS = FINE_STATUS_FILTER_OPTIONS;

/**
 * @deprecated Import `FINE_SEVERITY_FILTER_OPTIONS` from
 * `utils/status-maps.ts` instead.
 */
export const FINE_SEVERITY_OPTIONS = FINE_SEVERITY_FILTER_OPTIONS;

export const FINE_SORT_OPTIONS = [
  { value: 'infraction_date_desc', label: 'Data infração (recente)' },
  { value: 'infraction_date_asc', label: 'Data infração (antiga)' },
  { value: 'due_date_asc', label: 'Vencimento (próximo)' },
  { value: 'due_date_desc', label: 'Vencimento (distante)' },
  { value: 'amount_desc', label: 'Valor (maior)' },
  { value: 'amount_asc', label: 'Valor (menor)' },
  { value: 'created_desc', label: 'Cadastro (recente)' },
  { value: 'created_asc', label: 'Cadastro (antigo)' },
] as const;

/** Item as returned by the fleet-wide listing endpoint. */
export interface FineListItem extends FineLinkedFields {
  id: string;
  vehicleId: string;
  driverId: string | null;
  description: string;
  /** ISO date-time */
  infractionDate: string;
  amountCents: number;
  severity: FineSeverity;
  status: FineStatus;
  /** ISO date */
  dueDate: string | null;
  /** ISO date-time */
  createdDate: string;
  /** V123 — ausente em resposta antiga = Locadora. */
  paidBy?: ExpensePaidBy;
}

export interface Fine extends FineLinkedFields {
  id: string;
  createdDate: string;
  modifyDate: string | null;
  companyId: string;
  vehicleId: string;
  driverId: string | null;
  infractionCode: string | null;
  description: string;
  infractionDate: string;
  location: string | null;
  amountCents: number;
  points: number | null;
  severity: FineSeverity;
  dueDate: string | null;
  status: FineStatus;
  paidDate: string | null;
  notes: string | null;
  /** V123 — ausente em resposta antiga = Locadora. */
  paidBy?: ExpensePaidBy;
  /** FEAT-0657 — nulo/ausente = nenhuma cobrança gerada. */
  driverCharge?: FineDriverCharge | null;
  /** V211 — recursos da multa, do mais antigo ao mais novo; ausente em resposta antiga = nenhum. */
  appeals?: FineAppeal[];
  /** V211 — passos datados do histórico; ausente em resposta antiga = o histórico se deriva da multa. */
  timeline?: FineTimelineEvent[];
  /**
   * V211 — recurso deferido que deixou uma cobrança ao motorista aberta ou já paga. O servidor não
   * a cancela (fluxo do Asaas): a tela só avisa e leva até a cobrança. Nulo/ausente = nada a avisar.
   */
  driverChargeAttention?: FineDriverChargeAttention | null;
}

export interface FineDriverChargeAttention {
  chargeId: string;
  /** O status do ajuste (V141); `PAID` = o motorista já pagou. */
  status: string;
}

export interface CreateFineRequest {
  vehicleId: string;
  driverId?: string | null;
  infractionCode?: string | null;
  description: string;
  /** ISO date-time (yyyy-MM-ddTHH:mm:ss) */
  infractionDate: string;
  location?: string | null;
  amountCents: number;
  points?: number | null;
  severity: FineSeverity;
  dueDate?: string | null;
  status?: FineStatus | null;
  paidDate?: string | null;
  notes?: string | null;
  /** V123 — omitido: Locadora no create, mantém o gravado no update. */
  paidBy?: ExpensePaidBy;
  /** FEAT-0592 — tem de ser deste veículo. Omitido: o servidor liga pelo dia da infração. */
  rentalId?: string;
  /**
   * FEAT-0607 / FIX-0888 — "Sem aluguel" escolhido: não liga a nenhum aluguel, nem pela data.
   * Nunca junto com `rentalId` (400). Omitido: o servidor resolve como acima.
   */
  noRental?: true;
}

export interface UpdateFineRequest {
  driverId?: string | null;
  infractionCode?: string | null;
  description: string;
  infractionDate: string;
  location?: string | null;
  amountCents: number;
  points?: number | null;
  severity: FineSeverity;
  dueDate?: string | null;
  status: FineStatus;
  paidDate?: string | null;
  notes?: string | null;
  /** V123 — omitido: Locadora no create, mantém o gravado no update. */
  paidBy?: ExpensePaidBy;
  /** FEAT-0592 — omitido mantém o vínculo; junto com `unlinkRental` o servidor devolve 400. */
  rentalId?: string;
  /** FEAT-0592 — `true` desfaz o vínculo com o aluguel. */
  unlinkRental?: boolean;
}

export interface PayFineRequest {
  /** ISO date */
  paidDate?: string;
}

/** `paidBy` do `GET /v1/fines`. */
export type FinePaidByFilter = ExpensePaidBy | 'PENDING';

/** O `q` do `GET /v1/fines` tem até 100 caracteres. */
export const FINE_QUERY_MAX = 100;

export interface FineFilters {
  vehicleId?: string;
  driverId?: string;
  rentalId?: string;
  status?: FineStatus | '';
  source?: FineSourceFilter | '';
  severity?: FineSeverity | '';
  /** FEAT-0657 — `true` traz só as multas com "quem assume" a decidir. */
  responsibilityPending?: boolean;
  /** Quem paga (o tile "Com o motorista" filtra `DRIVER`); `PENDING` = a decidir. */
  paidBy?: FinePaidByFilter;
  /** Em aberto que vencem de hoje até hoje+N dias; as vencidas ficam de fora. */
  dueWithinDays?: number;
  /** Busca no servidor: placa (com ou sem hífen), modelo, motorista, infração ou nº do auto. */
  q?: string;
  from?: string;
  to?: string;
  sort?: string;
  page?: number;
  size?: number;
}

/**
 * FEAT-0652 — `GET /v1/fines/summary` (`FineSummaryDto`, FEAT-0523): os números da empresa
 * inteira para os quatro cards do topo da página Multas. Contagens e centavos; o filtro da
 * lista não muda nada aqui.
 */
export interface FineSummary {
  /** Multas em aberto (PENDING) e o total delas. */
  openCount: number;
  openCents: number;
  /** Multas cujo custo é do motorista. */
  passedToDriverCount: number;
  passedToDriverCents: number;
  /** Em aberto com vencimento de hoje até a janela do backend (7 dias). */
  dueSoonCount: number;
  dueSoonCents: number;
  /** Pagas com data de pagamento no mês corrente (Brasília). */
  paidThisMonthCount: number;
  paidThisMonthCents: number;
  /** FEAT-0657 — multas com "quem assume" a decidir (o chip "A decidir"). Ausente = 0. */
  responsibilityPendingCount?: number;
  /** O valor das multas "A decidir". Ausente em resposta antiga. */
  responsibilityPendingCents?: number;
  /**
   * O tile "Com o motorista": multas que o motorista assumiu, o total delas e quanto disso já
   * foi pago (a barra é pago/assumido). Ausentes em resposta antiga: vale o `passedToDriver*`.
   */
  driverAssumedCount?: number;
  driverAssumedCents?: number;
  driverAssumedPaidCents?: number;
}
