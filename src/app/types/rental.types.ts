import { OverdueFeeSummary } from './overdue.types';
import { PagedResponse } from './paged.types';
import type { ChargeResolutionDto, ChargeResolutionOnClose, ChargeResolutionOutcome } from './charge-resolution.types';

export type RentalStatus = 'RESERVED' | 'ACTIVE' | 'COMPLETED' | 'CANCELED';
/** `ADJUSTMENT` (V141): Ajuste, cobrança avulsa ao motorista. Nunca "Aluguel", nunca gerada de novo. */
/** `AGREEMENT` (FEAT-0573): parcela de um acordo (renegociação). */
export type ChargeKind =
  | 'RENTAL_TOTAL'
  | 'RENTAL_PERIOD'
  | 'CAUCAO'
  | 'OVERDUE_FEE'
  | 'ADJUSTMENT'
  | 'AGREEMENT';
export type ChargeStatus =
  | 'PENDING'
  | 'PAID'
  | 'PAST_DUE'
  | 'FAILED'
  | 'CANCELED'
  | 'REFUNDED'
  | 'RELEASED'
  | 'DISPUTED'
  /** FEAT-0573 — saiu de cobrança porque entrou num acordo. Terminal, nunca aberta. */
  | 'RENEGOTIATED'
  /** "Não vai pagar": fora de atrasada e de a receber, nunca recebida; segue como dívida do motorista. */
  | 'LOSS';
export type RentalBillingFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';
/** Método de devolução da caução no fechamento (complete/cancel). */
export type CaucaoRefundMethod = 'AUTOMATIC' | 'MANUAL' | 'NONE';

/** Payload opcional de devolução da caução enviado em complete/cancel. */
export interface CaucaoRefundPayload {
  amount: number; // cents (long)
  method: CaucaoRefundMethod;
}

/**
 * Como o carro fica ao encerrar o aluguel. Ausente = `AVAILABLE`, o comportamento de antes.
 * `SINISTRO` também abre um registro em Sinistros, com `sinistroNote` como descrição.
 */
export type EndRentalVehicleOutcome = 'AVAILABLE' | 'MAINTENANCE' | 'SINISTRO';

/** Limite do servidor para `sinistroNote` ("O que aconteceu?"). */
export const SINISTRO_NOTE_MAX = 500;

/**
 * Payload opcional do POST /rentals/{id}/complete. Todos os campos são
 * opcionais — endpoint aceita body vazio.
 */
export interface CompleteRentalPayload {
  completedAt?: string; // yyyy-MM-dd
  /**
   * V53 — data E HORA da devolução, em horário local, **sem offset**
   * (`2026-07-22T23:00:00`). Só existe para decidir a multa por atraso: a
   * tolerância é contada em horas e sem hora não haveria como aplicá-la.
   * Quando vem junto de `completedAt`, as duas datas precisam coincidir.
   */
  actualReturnAt?: string;
  endReason?: string; // <= 500
  caucaoRefund?: CaucaoRefundPayload;
  /**
   * Opt-in destrutivo: apaga também no Asaas as cobranças vencidas e não pagas.
   * Default `false` no backend — as vencidas ficam e seguem cobráveis.
   */
  removeOverdueCharges?: boolean;
  /** Ver {@link EndRentalVehicleOutcome}. */
  vehicleOutcome?: EndRentalVehicleOutcome;
  /** Só é lida com `vehicleOutcome: 'SINISTRO'`; até {@link SINISTRO_NOTE_MAX} caracteres. */
  sinistroNote?: string;
  /** "Resolver parcela": uma resposta por parcela vencida sem Asaas; a que não vier segue em atraso. */
  chargeResolutions?: readonly ChargeResolutionOnClose[];
}

/**
 * Payload opcional do POST /rentals/{id}/cancel. Mesma shape do complete,
 * porém com `canceledAt` em vez de `completedAt`.
 */
export interface CancelRentalPayload {
  canceledAt?: string; // yyyy-MM-dd
  endReason?: string; // <= 500
  caucaoRefund?: CaucaoRefundPayload;
  /** Ver {@link CompleteRentalPayload.removeOverdueCharges}. */
  removeOverdueCharges?: boolean;
  /** Ver {@link CompleteRentalPayload.vehicleOutcome}. */
  vehicleOutcome?: EndRentalVehicleOutcome;
  /** Ver {@link CompleteRentalPayload.sinistroNote}. */
  sinistroNote?: string;
  /** Ver {@link CompleteRentalPayload.chargeResolutions}. */
  chargeResolutions?: readonly ChargeResolutionOnClose[];
}

/**
 * FEAT-0345/0347 — desfecho REAL de cada cobrança quando o admin, em sessão de EDIÇÃO,
 * cancela ou exclui um aluguel. Só vem nessa sessão.
 */
export type ChargeRemovalOutcome =
  | 'REMOVED_AT_GATEWAY'
  | 'NO_GATEWAY_LINK'
  | 'REMOVAL_REFUSED'
  | 'ALREADY_CLOSED'
  | 'NOT_CANCELED'
  | 'KEPT_PAID'
  | 'KEPT_OVERDUE'
  | 'KEPT_DISPUTED'
  | 'KEPT_CLOSED';

export interface RentalChargeRemovalDto {
  chargeId: string;
  kind: ChargeKind;
  /** Centavos. */
  amount: number;
  outcome: ChargeRemovalOutcome;
  /** Texto pt-BR para o operador (sem dado pessoal). */
  message: string;
}

/** POST /rentals/{id}/cancel em sessão de suporte: o aluguel (campos no topo) + desfechos. */
export type RentalSupportCancelResponse = RentalResponseDto & {
  chargeRemovals: RentalChargeRemovalDto[];
};

/** DELETE /rentals/{id} em sessão de suporte (200, não 204). */
export interface RentalSupportDeleteResponse {
  rentalId: string;
  chargeRemovals: RentalChargeRemovalDto[];
}

export function caucaoRefundMethodLabel(m: CaucaoRefundMethod): string {
  switch (m) {
    case 'AUTOMATIC':
      return 'Automática';
    case 'MANUAL':
      return 'Manual';
    case 'NONE':
      return 'Não devolvida';
  }
}
/** V29: fonte do PDF de contrato — AUTO (gera do template) ou MANUAL (upload). */
export type RentalContractSource = 'AUTO' | 'MANUAL';
/** V29: unidade da multa de atraso — PERCENT (basis-points 0-10000) ou FIXED (centavos). */
export type RentalLateFineType = 'PERCENT' | 'FIXED';

export const BILLING_FREQUENCY_OPTIONS: Array<{
  value: RentalBillingFrequency;
  label: string;
  shortLabel: string;
  perUnitLabel: string;
}> = [
  { value: 'DAILY', label: 'Diária', shortLabel: 'Diária', perUnitLabel: 'diária' },
  { value: 'WEEKLY', label: 'Semanal', shortLabel: 'Semanal', perUnitLabel: 'semanal' },
  { value: 'MONTHLY', label: 'Mensal', shortLabel: 'Mensal', perUnitLabel: 'mensal' },
];

export function billingFrequencyLabel(f: RentalBillingFrequency): string {
  return BILLING_FREQUENCY_OPTIONS.find((o) => o.value === f)?.label ?? f;
}

/**
 * Label for the rental's `periodRate` field, adapted to the billing frequency.
 *
 * The stored value is "amount per billing period" — per day if DAILY,
 * per week if WEEKLY, per month if MONTHLY.
 */
export function rentalRateLabel(f: RentalBillingFrequency): string {
  switch (f) {
    case 'WEEKLY':
      return 'Valor semanal';
    case 'MONTHLY':
      return 'Valor mensal';
    case 'DAILY':
    default:
      return 'Valor diário';
  }
}

export interface RentalChargeDto {
  id: string;
  kind: ChargeKind;
  amount: number; // cents
  status: ChargeStatus;
  /**
   * FIX-0122/FIX-0476 — `INTERNAL` desde a V56 (multa por atraso, nunca vai ao gateway).
   * NÃO use para saber se a cobrança existe no Asaas: linhas legadas continuam `ASAAS`
   * sem nunca terem ido lá. Quem prova existência no gateway é o `externalId`.
   */
  provider: 'ASAAS' | 'INTERNAL';
  externalId: string | null;
  checkoutUrl: string | null;
  paidAt: string | null; // ISO
  /** Quando o estorno foi registrado. O backend sempre manda a chave; nulo se não houve. */
  refundedAt?: string | null; // ISO
  /** V29+/#46 — per-period bookkeeping. Null for legacy RENTAL_TOTAL/CAUCAO. */
  dueDate: string | null; // yyyy-MM-dd
  periodIndex: number | null;
  /** Dias que a cobrança de período cobre, nas duas regras; ausente = backend antigo, `null` nas demais. */
  periodDays?: number | null;
  /**
   * FIX-0753/0755 — por que a emissão no gateway falhou. Só vem em `FAILED`:
   * código estável + mensagem pt-BR já legível ao locador. Ausente/nulo nas demais.
   */
  failureCode?: string | null;
  failureReason?: string | null;
  /**
   * V118 — só em `FAILED` de aluguel em curso, e nunca para o motorista: a categoria do
   * motivo, a frase pronta do aviso à locadora e se o sistema ainda tenta sozinho.
   */
  failureCategory?: 'TRANSIENT' | 'DATA' | 'OTHER' | null;
  failureNotice?: string | null;
  autoRetrying?: boolean | null;
  /** V118 — quantas vezes a cobrança foi gerada de novo (0 = nunca). */
  reissueCount?: number;
  /**
   * FEAT-0573 (aditivos, opcionais: backend anterior não manda). Parcela i de N
   * (1 de 1 sem plano), desconto em centavos e o valor cheio antes dele.
   */
  instalmentIndex?: number;
  instalmentCount?: number;
  discountCents?: number;
  originalAmountCents?: number | null;
  /** A cobrança nasceu deste acordo. */
  agreementId?: string | null;
  agreementSeq?: number | null;
  /** A cobrança saiu de cobrança e entrou neste acordo (status RENEGOTIATED). */
  renegotiatedInAgreementId?: string | null;
  renegotiatedInAgreementSeq?: number | null;
  receivedOutside?: boolean;
  receivedOutsideOn?: string | null;
  /** Quem marcou como paga / registrou recebida por fora. */
  settledBy?: { userId: string; name: string } | null;
  /** Notas do aluguel: nulo para o motorista, sem a chave e enquanto ninguém marcou. */
  invoice?: {
    status: 'ISSUED' | 'NOT_NEEDED';
    noteNumber: string | null;
    issuedOn: string | null;
  } | null;
  /** O período que a cobrança cobre; nulo na cobrança única, na caução e para o motorista. */
  periodStart?: string | null;
  periodEnd?: string | null;
  /** "Resolver parcela": a resposta que vale agora. Ausente em servidor anterior. */
  resolution?: ChargeResolutionDto | null;
  /** Aceita uma resposta agora (aluguel encerrado). */
  canResolve?: boolean;
  /** Aceita uma resposta dentro do concluir ou do cancelar (aluguel aberto). */
  canResolveOnClose?: boolean;
  /** As respostas possíveis agora, para os dois casos acima; vazio quando nenhuma. */
  allowedOutcomes?: readonly ChargeResolutionOutcome[];
}

/** V118 — `GET /v1/charges/attention`: uma cobrança FAILED com o aviso à locadora. */
export interface FailedChargeNoticeDto {
  chargeId: string;
  rentalId: string;
  driverName: string;
  amount: number; // cents
  dueDate: string | null;
  periodIndex: number | null;
  category: 'TRANSIENT' | 'DATA' | 'OTHER';
  failureCode: string | null;
  reason: string;
  message: string;
  autoRetrying: boolean;
  needsAttention: boolean;
  /**
   * V141 — o tipo da cobrança (`RentalChargeKindEnum`). Opcional: back-end anterior não manda.
   * `ADJUSTMENT` nunca é gerado de novo (o back-end responde 409).
   */
  kind?: ChargeKind | null;
}

/** Desfecho de `POST /v1/rentals/{rentalId}/charges/{chargeId}/cancel`. */
export type ChargeCancelOutcome =
  | 'REMOVED_AT_GATEWAY'
  | 'NO_GATEWAY_LINK'
  | 'REMOVAL_PENDING_SWEEP'
  | 'ALREADY_CLOSED'
  | 'ALREADY_PAID';

export interface ChargeCancelResponse {
  outcome: ChargeCancelOutcome;
  status: string;
  hint: string | null;
  /**
   * `true` só quando o pedido trouxe `markCaucaoReceived` E o cancelamento foi
   * confirmado (removida no Asaas, ou sem link lá): a caução ficou "recebida por
   * fora". Ausente em respostas antigas.
   */
  caucaoMarkedReceived?: boolean;
}

/**
 * Resultado da emissão no gateway, devolvido APENAS pelo `POST /v1/rentals`
 * (aditivo: respostas antigas e o GET não o trazem).
 *
 * `failed > 0` quer dizer que o aluguel EXISTE mas parte das cobranças não foi
 * criada no Asaas agora — o backend tenta de novo sozinho e cada linha FAILED
 * tem "Regerar". `local` são as que nunca iriam ao gateway (vencimento passado).
 */
export interface RentalChargeSyncDto {
  requested: number;
  created: number;
  failed: number;
  local: number;
}

export interface RentalResponseDto {
  id: string;
  vehicleId: string;
  driverId: string;
  startDate: string; // yyyy-MM-dd
  endDate: string;
  /**
   * Amount per billing period (in cents). Per-day if
   * `billingFrequency === 'DAILY'`, per-week if 'WEEKLY',
   * per-month if 'MONTHLY'.
   */
  periodRate: number; // cents
  totalAmount: number; // cents
  caucaoAmount: number; // cents; 0 = sem caução
  /**
   * True quando o proprietário marcou a caução como recebida "por fora"
   * (dinheiro / PIX manual) — impede geração de nova cobrança de caução.
   */
  caucaoPaid: boolean;
  status: RentalStatus;
  billingFrequency: RentalBillingFrequency;
  /**
   * When true, backend generates Asaas charges automatically and moves the
   * rental to ACTIVE via webhook. When false, the owner activates manually via
   * POST /rentals/{id}/activate — no Asaas interaction.
   */
  automaticCharge?: boolean;
  notes: string | null;
  // V29: campos financeiros + fonte do contrato
  initialKm: number | null;
  pickupDate: string | null; // ISO
  firstPaymentDate: string | null; // yyyy-MM-dd
  dailyInterestAmount: number | null; // cents/day — LEGADO: aluguel novo usa o % ao mês
  /** Juros de mora em % ao mês (2 casas). Nulo em aluguel legado (só R$/dia). */
  lateInterestPercentPerMonth?: number | null;
  lateFineType: RentalLateFineType | null;
  lateFineValue: number | null; // PERCENT: basis-points; FIXED: cents
  contractSource: RentalContractSource | null;
  // V32
  franchiseKm: number | null;
  returnFuelPolicy: string | null;
  /** V113: preço do km além da franquia, em CENTAVOS (`50` = R$ 0,50). `null` = não informado. */
  extraKmPrice?: number | null;
  charges: RentalChargeDto[];
  /** Só na resposta do create. Ver {@link RentalChargeSyncDto}. */
  chargeSync?: RentalChargeSyncDto | null;
  createdAt: string;
  modifiedAt: string;
  /** O nome que o JSON de fato traz (`RentalResponseDto.createdDate`); `createdAt` não chega. */
  createdDate?: string | null;
  /** Gravado na ativação e nunca apagado: segue preenchido depois de concluir ou cancelar. */
  activatedAt?: string | null;
  // Encerramento (COMPLETED / CANCELED).
  /** True quando o encerramento ocorreu antes do endDate programado. */
  endedEarly?: boolean;
  /** Motivo livre (<=500) informado ao concluir/cancelar. */
  endReason?: string | null;
  /** Valor da caução efetivamente devolvido (cents). */
  caucaoRefundedAmount?: number | null;
  /** Timestamp ISO da devolução da caução. */
  caucaoRefundedAt?: string | null;
  /** Método de devolução escolhido no encerramento. */
  caucaoRefundMethod?: CaucaoRefundMethod | null;
  /** Data de conclusão (yyyy-MM-dd). Presente quando status=COMPLETED. */
  completedAt?: string | null;
  /** Data de cancelamento (yyyy-MM-dd). Presente quando status=CANCELED. */
  canceledAt?: string | null;
  /**
   * V53 — a conta da multa por devolução em atraso, quando houve uma. `null`
   * (ou ausente) significa que nada foi cobrado: devolução no prazo, aluguel
   * ainda não concluído, ou multa de zero centavo, que o backend nunca lança.
   */
  overdueFee?: OverdueFeeSummary | null;
  /** V151 — tamanho do tempo mínimo em dias; `null`/ausente = aluguel de data fixa. */
  minimumTermDays?: number | null;
  /** V151 — quantas renovações o aluguel já teve (ausente = backend antigo = 0). */
  renewalCount?: number;
  /**
   * V233 — como o último período incompleto é cobrado: `USED_DAYS` só os dias usados,
   * `FULL_PERIOD` (ou ausente = backend antigo) o período inteiro.
   */
  lastPeriodRule?: string | null;
}

export interface RentalListItemDto {
  id: string;
  vehicleId: string;
  driverId: string;
  startDate: string;
  endDate: string;
  totalAmount: number;
  caucaoAmount: number;
  status: RentalStatus;
  billingFrequency: RentalBillingFrequency;
  /**
   * When true, activation happens automatically via Asaas webhook after
   * payment confirmation. Manual activation stays available regardless — the
   * activate endpoint no longer requires a confirmed payment.
   */
  automaticCharge?: boolean;
  /*
   * DENORMALIZADOS na linha, para a lista nao precisar de `/v1/vehicles` nem de
   * `/v1/drivers`. O MOTORISTA nao alcanca esses dois (403), entao antes ele via
   * "—" em placa e motorista; agora a propria linha diz.
   *
   * Opcionais de proposito: uma resposta anterior nao os manda, e a lista cai no
   * cadastro carregado (OWNER/MANAGER) em vez de mostrar "undefined".
   */
  vehiclePlate?: string | null;
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
  /** FEAT-0774: a cor do cadastro, texto livre. Sem ela o desenho do carro sai branco. */
  vehicleColor?: string | null;
  driverName?: string | null;
}

export interface RentalUpdateRequest {
  vehicleId: string;
  driverId: string;
  startDate: string;
  endDate: string;
  periodRate: number;
  billingFrequency: RentalBillingFrequency;
  caucaoAmount?: number;
  /** Marca a caução como recebida fora do sistema (dinheiro / PIX manual). */
  caucaoPaid?: boolean;
  notes?: string;
  // V29: campos financeiros editáveis (contractSource é imutável após create)
  initialKm?: number | null;
  pickupDate?: string | null;
  firstPaymentDate?: string | null;
  dailyInterestAmount?: number | null;
  /** Juros de mora em % ao mês (até 2 casas). Omitido na edição = mantém o do aluguel. */
  lateInterestPercentPerMonth?: number | null;
  lateFineType?: RentalLateFineType | null;
  lateFineValue?: number | null;
  // V32
  franchiseKm?: number | null;
  returnFuelPolicy?: string | null;
  /**
   * V113, centavos. PUT PARCIAL: `null`/ausente mantém o gravado, `0` limpa, positivo
   * sobrescreve. No create, `null` ou `0` = não informado.
   */
  extraKmPrice?: number | null;
}

export interface CreateRentalRequest {
  vehicleId: string;
  driverId: string;
  startDate: string;
  endDate: string;
  periodRate: number; // cents
  billingFrequency: RentalBillingFrequency;
  caucaoAmount?: number; // cents, default 0
  /** Marca a caução como recebida fora do sistema (dinheiro / PIX manual). */
  caucaoPaid?: boolean;
  /**
   * When true, backend integrates with Asaas and generates charges.
   * When false (default), rental is just registered and owner activates manually.
   */
  automaticCharge?: boolean;
  notes?: string;
  // V29: campos financeiros + fonte do contrato
  initialKm?: number | null;
  pickupDate?: string | null;
  firstPaymentDate?: string | null;
  /** Aluguel novo não usa juros em R$/dia: > 0 é recusado (DAILY_INTEREST_DEPRECATED). */
  dailyInterestAmount?: number | null;
  /** Juros de mora em % ao mês (até 2 casas). Omitido = sem juros. */
  lateInterestPercentPerMonth?: number | null;
  lateFineType?: RentalLateFineType | null;
  lateFineValue?: number | null;
  /**
   * AUTO: gera contrato do template configurado. Null → backend infere (AUTO
   * se company tem template, senão MANUAL). AUTO sem template retorna 409.
   */
  contractSource?: RentalContractSource | null;
  // V32
  franchiseKm?: number | null;
  returnFuelPolicy?: string | null;
  /**
   * V113, centavos. PUT PARCIAL: `null`/ausente mantém o gravado, `0` limpa, positivo
   * sobrescreve. No create, `null` ou `0` = não informado.
   */
  extraKmPrice?: number | null;
  /**
   * FEAT-0573 — plano de cobrança (desconto / parcelas). Só é enviado quando o
   * recurso está liberado para a conta E o usuário montou um plano; ausente =
   * comportamento de hoje.
   */
  chargePlan?: ChargePlanDto | null;
  /**
   * V151 — "Fica pelo menos até esta data": `true` faz o servidor gravar em
   * `minimumTermDays` os dias entre `startDate` e `endDate`. O aluguel continua com fim,
   * cronograma e contrato de sempre; no fim o dono renova. Ausente = data fixa.
   */
  minimumTerm?: boolean;
}

/** FEAT-0573 — `ChargePlanDto` (contrato B2). Dinheiro em centavos, datas yyyy-MM-dd. */
export interface ChargePlanInstalment {
  dueDate: string;
  amountCents: number;
}

export interface ChargePlanDiscount {
  type: 'AMOUNT' | 'PERCENT';
  /** AMOUNT: centavos ≥ 1. PERCENT: basis points 1–9999. */
  value: number;
  firstPeriods: number;
}

export interface ChargePlanOverride {
  target: 'CAUCAO' | 'PERIOD';
  /** Obrigatório para PERIOD, nulo para CAUCAO. */
  periodIndex: number | null;
  instalments: ChargePlanInstalment[];
}

export interface ChargePlanDto {
  discount: ChargePlanDiscount | null;
  /**
   * `intervalDays` é a QUANTIDADE do intervalo na unidade `intervalUnit` (adição ao contrato
   * B2, 12/11): DAYS, WEEKS (7 dias) ou MONTHS (30 dias). Sem a unidade = DAYS.
   */
  defaultSplit: { count: number; intervalDays: number; intervalUnit?: 'DAYS' | 'WEEKS' | 'MONTHS' } | null;
  overrides: ChargePlanOverride[] | null;
}

/**
 * Chave do `state` de navegação com que o formulário entrega o `chargeSync` ao
 * detalhe logo após criar. É estado de UMA navegação (não persiste em recarga),
 * porque o aviso só é verdade no instante da criação.
 */
export const RENTAL_CHARGE_SYNC_STATE_KEY = 'chargeSync';

/** Para onde a cobrança da prévia vai: gateway (Asaas) ou só registro local. */
export type ChargePreviewDestination = 'ASAAS' | 'LOCAL';

export interface RentalChargePreviewItemDto {
  kind: 'RENTAL_PERIOD' | 'CAUCAO';
  index: number;
  dueDate: string; // yyyy-MM-dd
  amountCents: number;
  destination: ChargePreviewDestination;
  /** FEAT-0573 (aditivos). Ausentes = 1 de 1, sem desconto. */
  instalmentIndex?: number;
  instalmentCount?: number;
  discountCents?: number;
  originalAmountCents?: number | null;
  fineFixedCents?: number | null;
  /** `"CAUCAO"` ou `"PERIOD:<index>"`. */
  group?: string;
  /** Dias que o período cobre, venha a cobrança inteira ou não; ausente = backend antigo ou caução. */
  periodDays?: number | null;
}

/** Motivo pelo qual o aluguel NÃO pode ser criado com estes dados. */
export interface RentalChargePreviewBlockerDto {
  code: string;
  message: string;
}

/**
 * `POST /v1/rentals/charge-preview` — mesmo corpo do create, nada é gravado e
 * nenhum gateway é chamado. É o que o diálogo de confirmação mostra.
 */
export interface RentalChargePreviewDto {
  automaticCharge: boolean;
  willCreateInGateway: boolean;
  charges: RentalChargePreviewItemDto[];
  totalCents: number;
  gatewayCount: number;
  localCount: number;
  firstDueDate: string | null;
  blocker: RentalChargePreviewBlockerDto | null;
  /** FEAT-0573 (aditivos). */
  originalTotalCents?: number;
  discountTotalCents?: number;
}

/**
 * `POST /v1/rentals/{id}/charges/{chargeId}/reconcile` — o gateway é consultado
 * e o veredito COPIADO; nunca é baixa manual. `NO_CHANGE` inclui "inconclusivo".
 */
export interface RentalChargeReconcileDto {
  outcome: 'SYNCED' | 'NO_CHANGE';
  /** Veredito cru do gateway — para dizer ao dono o que o provedor respondeu. */
  remoteStatus: string | null;
  /** Status local depois da reconciliação. */
  status: ChargeStatus;
}

/**
 * Resultado de `POST /v1/rentals/{id}/charges/{chargeId}/retry`.
 *
 * `CANCELED` e `SKIPPED` são os dois desfechos em que NADA foi reemitido: o
 * aluguel já não estava em andamento (ou a caução foi recebida por fora), ou a
 * cobrança mudou de estado no meio da chamada (ex.: webhook de pagamento).
 */
export interface RentalChargeRetryDto {
  outcome: 'RETRIED' | 'ALREADY_PAID' | 'ALREADY_REFUNDED' | 'CANCELED' | 'SKIPPED';
  externalId: string | null;
  checkoutUrl: string | null;
  retryCount: number;
}

export interface RentalFilters {
  status?: RentalStatus | '';
  vehicleId?: string;
  driverId?: string;
  /** Period lower bound (yyyy-MM-dd). Backend uses overlap semantics. */
  from?: string;
  /** Period upper bound (yyyy-MM-dd). */
  to?: string;
  /** Only rentals with at least one overdue charge (the dashboard alert's list). */
  overdueCharges?: boolean;
  page?: number;
  size?: number;
}

/**
 * @deprecated Use `PagedResponse<T>` from `types/paged.types.ts` instead.
 * Kept as a type alias so existing rentals imports don't break.
 */
export type RentalPagedResponse<T> = PagedResponse<T>;

/**
 * Rental status filter options + label/chip resolver — re-exported from the
 * central `utils/status-maps.ts` to keep this module as a stable public
 * surface for the rentals feature.
 */
import {
  RENTAL_STATUS_FILTER_OPTIONS,
  rentalStatusMeta,
} from '../utils/status-maps';

export const RENTAL_STATUS_OPTIONS = RENTAL_STATUS_FILTER_OPTIONS;

export function rentalStatusInfo(status: RentalStatus): { label: string; chip: string } {
  const meta = rentalStatusMeta(status);
  return { label: meta.label, chip: meta.chip };
}

const CHARGE_STATUS_META: Record<ChargeStatus, { label: string; chip: string }> = {
  PENDING: { label: 'Pendente', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200' },
  PAID: { label: 'Pago', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' },
  PAST_DUE: { label: 'Atrasada', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  FAILED: { label: 'Falhou', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  CANCELED: { label: 'Cancelada', chip: 'bg-surface-strong text-fg-soft' },
  REFUNDED: { label: 'Reembolsado', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200' },
  RELEASED: { label: 'Liberado', chip: 'bg-surface-strong text-fg-soft' },
  DISPUTED: { label: 'Contestada', chip: 'bg-purple-100 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300' },
  RENEGOTIATED: { label: 'Renegociada', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200' },
  LOSS: { label: 'Perda', chip: 'bg-chip-neutral text-fg-muted' },
};

/** Um estado que esta versão não conhece: rótulo neutro, nunca a página quebrada. */
const UNKNOWN_CHARGE_STATUS = { label: 'Outra situação', chip: 'bg-chip-neutral text-fg-muted' };

/** O par (status, vencimento) — o mínimo pra decidir se uma cobrança atrasou. */
export type ChargeStatusSource = Pick<RentalChargeDto, 'status' | 'dueDate'>;

/**
 * Atraso derivado em tempo de LEITURA — nunca persistido.
 *
 * `rental_charges.status` só vira `PAST_DUE` pelo webhook `PAYMENT_OVERDUE` do
 * Asaas, então aluguel manual (e qualquer linha que não passe pelo provedor)
 * ficaria `PENDING` pra sempre mesmo vencida, e a tela de detalhes chamava isso
 * de "Pendente".
 *
 * Mesmo precedente do `VehicleService.loadSchedule`, que deriva `OVERDUE` das
 * parcelas de financiamento na leitura em vez de gravar a transição.
 *
 * Regra (espelha `AsaasChargeService.isHistorical` no backend):
 *  - só `PENDING` pode virar atrasada — `PAID`/`CANCELED`/`REFUNDED`/
 *    `RELEASED`/`FAILED`/`DISPUTED` mandam no próprio chip;
 *  - `dueDate` nulo NÃO é atraso (linhas legadas `RENTAL_TOTAL`/`CAUCAO`);
 *  - estritamente ANTES de hoje — vencer hoje ainda não é atraso.
 *
 * Mesma regra da inadimplência do dashboard (`SQL_OVERDUE_CHARGES_FROM_WHERE`
 * em `DashboardRepositoryImpl`): lá, uma `PENDING` só é vencida com `due_date`
 * não nulo e anterior ao "hoje" do fuso de negócio. O FIX-0124 apagou o antigo
 * palpite `COALESCE(due_date, created_date + 30 dias)`, que fazia as duas telas
 * divergirem. O dashboard também soma `FAILED` e `PAST_DUE`; aqui essas já
 * chegam com o próprio chip, então não precisam ser derivadas.
 *
 * `today` é OBRIGATÓRIO de propósito. Um default `= todayInBusinessTz()`
 * deixaria qualquer chamador futuro reabrir um segundo relógio sem querer, que
 * é exatamente o que faria o chip e o contador "N atrasada(s)" divergirem numa
 * virada de meia-noite — e nenhum teste pegaria. Quem chama decide o "hoje", e
 * decide UMA vez. Formato `yyyy-MM-dd` no fuso de negócio, o mesmo de
 * `dueDate`, então comparar as strings já é comparar as datas.
 */
export function isChargeOverdue(charge: ChargeStatusSource, today: string): boolean {
  if (charge.status !== 'PENDING') return false;
  if (!charge.dueDate) return false;
  return charge.dueDate < today;
}

/** Status que a UI deve exibir: o do backend, ou `PAST_DUE` quando derivado. */
export function effectiveChargeStatus(charge: ChargeStatusSource, today: string): ChargeStatus {
  return isChargeOverdue(charge, today) ? 'PAST_DUE' : charge.status;
}

export function chargeStatusInfo(
  charge: ChargeStatusSource,
  today: string,
): { label: string; chip: string } {
  return CHARGE_STATUS_META[effectiveChargeStatus(charge, today)] ?? UNKNOWN_CHARGE_STATUS;
}

export function chargeKindLabel(kind: ChargeKind): string {
  const map: Record<ChargeKind, string> = {
    RENTAL_TOTAL: 'Aluguel',
    RENTAL_PERIOD: 'Aluguel — período',
    CAUCAO: 'Caução',
    OVERDUE_FEE: 'Multa por atraso',
    ADJUSTMENT: 'Ajuste',
    AGREEMENT: 'Acordo',
  };
  return map[kind];
}

/**
 * Timeline entry retornada por `GET /v1/rentals/{id}/history`.
 * `fromStatus` é null no evento inicial (create → RESERVED). `changedByName`
 * pode vir null quando o usuário original foi removido ou quando a transição
 * foi disparada por um webhook sem contexto de usuário.
 */
export interface RentalStatusHistoryDto {
  id: string;
  fromStatus: RentalStatus | null;
  toStatus: RentalStatus;
  changedBy: string | null;
  changedByName: string | null;
  reason: string | null;
  createdAt: string;
}

export type RentalDocumentKind = 'CONTRACT' | 'CHECKIN' | 'CHECKOUT';

/**
 * Metadata do PDF armazenado no Supabase Storage. Nunca inclui a URL —
 * o frontend obtém acesso via GET .../documents/{id}/signed-url que devolve
 * uma URL temporária.
 */
export interface RentalDocumentDto {
  id: string;
  rentalId: string;
  kind: RentalDocumentKind;
  mimeType: string;
  sizeBytes: number | null;
  generated: boolean;
  uploadedBy: string | null;
  createdDate: string;
}

export interface SignedUrlDto {
  url: string;
  expiresInSeconds: number;
}

export type SignatureStatus = 'NOT_REQUIRED' | 'PENDING' | 'SIGNED' | 'REFUSED' | 'EXPIRED';
/** `MANUAL` = contrato em papel marcado como assinado pelo operador (sem provider). */
export type SignatureProvider = 'AUTENTIQUE' | 'DOCUSIGN' | 'MANUAL';

export interface SignatureStatusDto {
  documentId: string;
  status: SignatureStatus;
  provider: SignatureProvider | null;
  externalDocumentId: string | null;
  signedAt: string | null;
}

export interface SignerRequest {
  name: string;
  email: string;
}

export type RentalPhotoKind = 'CHECKIN' | 'CHECKOUT';
export type RentalPhotoAngle =
  | 'FRONT'
  | 'BACK'
  | 'LEFT'
  | 'RIGHT'
  | 'FRONT_LEFT_TIRE'
  | 'FRONT_RIGHT_TIRE'
  | 'REAR_LEFT_TIRE'
  | 'REAR_RIGHT_TIRE'
  | 'ENGINE'
  | 'TRUNK'
  | 'DASHBOARD'
  | 'ODOMETER'
  | 'FRONT_SEAT'
  | 'REAR_SEAT'
  // Moto (V175): só aparecem em vistoria de veículo `MOTORCYCLE`.
  | 'FRONT_WHEEL'
  | 'REAR_WHEEL'
  | 'CHAIN'
  | 'EXHAUST'
  | 'HANDLEBAR'
  | 'SEAT'
  | 'TOP_CASE'
  // Diagonais do carro (V186): o canto entre a frente ou a traseira e uma lateral.
  | 'FRONT_LEFT_CORNER'
  | 'FRONT_RIGHT_CORNER'
  | 'REAR_LEFT_CORNER'
  | 'REAR_RIGHT_CORNER';

/**
 * O roteiro do CARRO, na ordem da tela e do laudo — espelho de `InspectionPhotoSetEnum.CAR`
 * no backend, com os nomes de `AngleLabels`. Não reordenar sem sincronizar.
 *
 * As 4 diagonais (V186, decisão do dono de 2026-12-11) vêm logo depois das laterais, na
 * ordem dos pneus. Vistoria terminada antes delas segue o roteiro de antes: ver
 * {@link carPhotoAnglesFor}.
 */
export const RENTAL_PHOTO_ANGLES: Array<{ value: RentalPhotoAngle; label: string }> = [
  { value: 'FRONT', label: 'Frente' },
  { value: 'BACK', label: 'Traseira' },
  { value: 'LEFT', label: 'Lateral esquerda' },
  { value: 'RIGHT', label: 'Lateral direita' },
  { value: 'FRONT_LEFT_CORNER', label: 'Frente + lateral esquerda' },
  { value: 'FRONT_RIGHT_CORNER', label: 'Frente + lateral direita' },
  { value: 'REAR_LEFT_CORNER', label: 'Traseira + lateral esquerda' },
  { value: 'REAR_RIGHT_CORNER', label: 'Traseira + lateral direita' },
  { value: 'FRONT_LEFT_TIRE', label: 'Pneu dianteiro esquerdo' },
  { value: 'FRONT_RIGHT_TIRE', label: 'Pneu dianteiro direito' },
  { value: 'REAR_LEFT_TIRE', label: 'Pneu traseiro esquerdo' },
  { value: 'REAR_RIGHT_TIRE', label: 'Pneu traseiro direito' },
  { value: 'ENGINE', label: 'Motor' },
  { value: 'TRUNK', label: 'Porta-malas' },
  { value: 'DASHBOARD', label: 'Painel' },
  { value: 'ODOMETER', label: 'Hodômetro' },
  { value: 'FRONT_SEAT', label: 'Banco dianteiro' },
  { value: 'REAR_SEAT', label: 'Banco traseiro' },
];

/** As 4 diagonais do carro (V186). */
export const CAR_DIAGONAL_ANGLES: readonly RentalPhotoAngle[] = [
  'FRONT_LEFT_CORNER',
  'FRONT_RIGHT_CORNER',
  'REAR_LEFT_CORNER',
  'REAR_RIGHT_CORNER',
];

/** O roteiro do carro de antes das diagonais: os 14, na mesma ordem. */
export const LEGACY_CAR_PHOTO_ANGLES: Array<{ value: RentalPhotoAngle; label: string }> =
  RENTAL_PHOTO_ANGLES.filter((a) => !CAR_DIAGONAL_ANGLES.includes(a.value));

/**
 * O roteiro do carro de uma vistoria que não guarda o próprio roteiro (o lado de um aluguel,
 * e a vistoria agendada de antes da V186, que nasceu sem retrato).
 *
 * Decisão do dono (2026-12-11): o que foi feito antes das diagonais fica como estava, sem as
 * 4 como faltando. `fromBefore` diz se ela é de antes: no aluguel, o lado tem foto marcada
 * `beforeDiagonals`; na vistoria agendada sem retrato, ela já foi enviada. De antes e sem
 * nenhuma diagonal: o roteiro de 14. Senão, o de hoje. O backend aplica a mesma regra ao
 * laudo do aluguel (`InspectionPhotoSetEnum.requiredFor`).
 */
export function carPhotoAnglesFor(
  taken: Iterable<string>,
  fromBefore: boolean,
): Array<{ value: RentalPhotoAngle; label: string }> {
  if (!fromBefore) return RENTAL_PHOTO_ANGLES;
  for (const angle of taken) {
    if ((CAR_DIAGONAL_ANGLES as readonly string[]).includes(angle)) return RENTAL_PHOTO_ANGLES;
  }
  return LEGACY_CAR_PHOTO_ANGLES;
}

/**
 * As fotos OBRIGATÓRIAS da moto, na ordem do roteiro — espelho de
 * `InspectionPhotoSetEnum.MOTORCYCLE` no backend, com os rótulos de `AngleLabels`.
 *
 * Não é o roteiro de quem decide: a vistoria traz o dela (`requiredAngles` /
 * `optionalAngles`) e o aluguel pergunta ao servidor (`photo-set`). Esta lista é o
 * VOCABULÁRIO — nome e ordem — e a reserva quando o servidor não respondeu o roteiro.
 */
export const MOTORCYCLE_PHOTO_ANGLES: Array<{ value: RentalPhotoAngle; label: string }> = [
  { value: 'FRONT', label: 'Frente' },
  { value: 'BACK', label: 'Traseira' },
  { value: 'LEFT', label: 'Lateral esquerda' },
  { value: 'RIGHT', label: 'Lateral direita' },
  { value: 'FRONT_WHEEL', label: 'Pneu dianteiro' },
  { value: 'REAR_WHEEL', label: 'Pneu traseiro' },
  { value: 'ENGINE', label: 'Motor' },
  { value: 'CHAIN', label: 'Corrente e relação' },
  { value: 'EXHAUST', label: 'Escapamento' },
  { value: 'HANDLEBAR', label: 'Guidão, manetes e retrovisores' },
  { value: 'DASHBOARD', label: 'Painel' },
  { value: 'ODOMETER', label: 'Hodômetro' },
];

/** As fotos OPCIONAIS da moto: aceitas no envio, nunca cobradas para finalizar. */
export const MOTORCYCLE_OPTIONAL_PHOTO_ANGLES: Array<{ value: RentalPhotoAngle; label: string }> = [
  { value: 'SEAT', label: 'Banco' },
  { value: 'TOP_CASE', label: 'Baú ou bag de entrega' },
];

/**
 * Foto de vistoria com signedUrl inline. O backend embute o signedUrl
 * na listagem para evitar N+1 round-trips ao renderizar previews.
 */
export interface RentalPhotoDto {
  id: string;
  rentalId: string;
  kind: RentalPhotoKind;
  angle: RentalPhotoAngle;
  mimeType: string;
  sizeBytes: number | null;
  signedUrl: string | null;
  createdDate: string;
  /** V186: foto tirada antes das 4 diagonais do carro (o lado dela pode seguir os 14). */
  beforeDiagonals?: boolean;
}

// ---------------------------------------------------------------------------
// FIX-0752/0754 — preflight de aluguel. A regra vive SÓ no backend; estes tipos
// só descrevem o que ele devolve (200 do preflight e 400 do create/edit).
// ---------------------------------------------------------------------------

export type RentalPreflightSeverity = 'BLOCKING' | 'WARNING';

export interface RentalPreflightItem {
  /** Nome do campo do corpo do create (ou `driver.<campo>`); nulo = sem campo. */
  field: string | null;
  /** Código estável (UPPER_SNAKE): a tela decide pelo código, não pelo texto. */
  code: string;
  message: string;
  /** O que o campo aceita, em texto pronto para exibir. */
  acceptedValue: string | null;
  severity: RentalPreflightSeverity;
}

export interface RentalPreflightRange {
  min: number | null;
  /** Nulo = teto não configurado. */
  max: number | null;
}

export interface RentalPreflightLimits {
  /** Em percentual (1 = 1% ao mês). */
  interestPercentPerMonth: RentalPreflightRange | null;
  /** Em percentual (2 = 2%); a multa % é gravada em basis points. */
  finePercent: RentalPreflightRange | null;
  /** Menor cobrança emitida menos 1 centavo; nulo = nenhuma cobrança leva encargos. */
  fixedFineMaxCents: number | null;
  minChargeCents: number | null;
}

export interface RentalPreflightResponse {
  ok: boolean;
  issues: RentalPreflightItem[];
  warnings: RentalPreflightItem[];
  limits: RentalPreflightLimits | null;
  /** Rental readiness: the driver/vehicle data the rental needs and does not have. Absent on an older backend. */
  missing?: RentalMissing[];
}

// ---------------------------------------------------------------------------
// Rental readiness ("trava no aluguel", 08/12). The driver and vehicle records may stay
// incomplete; only creating the rental is blocked when it lacks something it uses. The same
// `missing` list comes from `GET /rentals/readiness`, the preflight and the create 409.
// ---------------------------------------------------------------------------

export type RentalMissingSubject = 'DRIVER' | 'VEHICLE';

/**
 * Known values. The backend may send others: the screen shows a generic label for them
 * (`rental-readiness.ts`), so the type stays an open string.
 */
export type RentalMissingKnownField =
  | 'CPF'
  | 'NAME'
  | 'CNH_NUMBER'
  | 'CNH_CATEGORY'
  | 'CNH_EXPIRY'
  | 'CNH_EXPIRED'
  | 'PLATE'
  | 'BRAND'
  | 'MODEL'
  | 'YEAR'
  | 'ADDRESS'
  | 'RG'
  | 'RENAVAM'
  | 'CHASSIS'
  | 'COLOR'
  | 'MARITAL_STATUS'
  | 'NATIONALITY'
  | 'EMAIL'
  | 'PHONE'
  | 'MILEAGE'
  | 'FUEL';

/** `INVALID`: the CPF/CNPJ is stored but fails the check digit. */
export type RentalMissingReason = 'MISSING' | 'EXPIRED' | 'INVALID' | 'SUSPENDED' | 'UNAVAILABLE';

export interface RentalMissing {
  subject: RentalMissingSubject;
  /** Id of the driver or vehicle. */
  id: string;
  field: string;
  reason: RentalMissingReason;
  /** `ALWAYS` = every rental needs it; `CONTRACT` = the company's contract template uses it. */
  usedBy: 'ALWAYS' | 'CONTRACT';
  /**
   * Extra data. Shared contract with the back-end (`RentalMissingItemDto.detail`): the expiry date
   * of an expired CNH as ISO `yyyy-MM-dd` (the same format as the `start` param);
   * `MAINTENANCE` / `INACTIVE` / `SINISTRO` for an unavailable vehicle. Pinned by `rental-readiness.contract.spec.ts`.
   */
  detail: string | null;
}

export interface RentalReadinessResponse {
  missing: RentalMissing[];
}

export interface RentalReadinessQuery {
  driverId?: string;
  vehicleId?: string;
  /** yyyy-MM-dd. */
  start: string;
  /** The rental's contract choice: with `MANUAL` ("Você envia o PDF") no contract field is checked. */
  contractMode?: RentalContractSource;
}

/** Corpo do preflight: o do create, mais `rentalId` quando for edição. */
export type RentalPreflightRequest = CreateRentalRequest & { rentalId?: string };
