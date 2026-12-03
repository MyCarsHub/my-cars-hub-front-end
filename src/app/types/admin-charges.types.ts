/** Abas da página Cobranças. Só leitura no P0 ("atrasado é nossa prova"). */
export type AdminChargeTab = 'FAILED' | 'OVERDUE';

export interface AdminChargeListItem {
  chargeId: string;
  rentalId: string;
  rentalStatus: string;
  kind: string;
  status: string;
  /** Centavos. */
  amountCents: number;
  /** yyyy-MM-dd */
  dueDate: string | null;
  /** Dias desde o vencimento (BRT); negativo = ainda vai vencer. */
  daysOverdue: number;
  failureCode: string | null;
  /** Motivo do gateway, saneado no servidor. */
  failureReason: string | null;
  companyId: string;
  companyName: string;
  companyInternal: boolean;
  driverId: string | null;
  driverName: string | null;
  /** Só mascarado; o WhatsApp pede o número ao endpoint auditado (DRIVER). */
  driverPhoneMasked: string | null;
}

export interface AdminChargesPage {
  tab: AdminChargeTab;
  includeInternal: boolean;
  content: AdminChargeListItem[];
  page: number;
  size: number;
  total: number;
  failedCount: number;
  overdueCount: number;
  /** Empresas para o select "Empresa" (ausente num servidor anterior aos filtros). */
  companyOptions?: AdminChargeCompanyOption[];
}

export interface AdminChargeCompanyOption {
  companyId: string;
  companyName: string;
}

/** Ordem da lista (`sort`); ausente = ordem padrão do servidor. */
export type AdminChargeSort =
  | 'DUE_ASC'
  | 'DUE_DESC'
  | 'AMOUNT_DESC'
  | 'AMOUNT_ASC'
  | 'COMPANY_ASC'
  | 'COMPANY_DESC'
  | 'KIND_ASC'
  | 'KIND_DESC'
  | 'STATUS_ASC'
  | 'STATUS_DESC';

/** Filtros da lista; os mesmos valem para `GET /admin/charges/retryable`. Vazio = sem filtro. */
export interface AdminChargeFilters {
  /** Busca por nome da empresa. */
  q?: string | null;
  status?: string | null;
  kind?: string | null;
  companyId?: string | null;
  /** yyyy-MM-dd, inclusivo. */
  dueFrom?: string | null;
  /** yyyy-MM-dd, inclusivo. */
  dueTo?: string | null;
}

export interface AdminChargesQuery extends AdminChargeFilters {
  tab: AdminChargeTab;
  includeInternal: boolean;
  page?: number;
  size?: number;
  sort?: AdminChargeSort | null;
}

/** Uma cobrança que pode tentar de novo agora (FAILED, no prazo), para o lote. */
export interface AdminRetryableCharge {
  chargeId: string;
  companyName: string;
  driverName: string | null;
  kind: string;
  amountCents: number;
  /** yyyy-MM-dd */
  dueDate: string | null;
}

/** `GET /admin/charges/retryable`: até um teto de itens; `total` conta todas as que podem. */
export interface AdminRetryableCharges {
  items: AdminRetryableCharge[];
  total: number;
}

// ---------------------------------------------------------------- admin v2 P1

/** Motivo FECHADO das ações de admin (o código vai para a trilha; a nota não). */
export type AdminActionReason =
  | 'PAID_OUTSIDE_GATEWAY'
  | 'CUSTOMER_REQUEST'
  | 'DATA_CORRECTION'
  | 'GATEWAY_FAILURE'
  | 'OTHER';

export interface AdminActionRequest {
  reason: AdminActionReason;
  note?: string | null;
}

/** "Recebida por fora" (só admin): motivo + dia do recebimento (yyyy-MM-dd, nunca futuro). */
export interface AdminReceivedOutsideRequest extends AdminActionRequest {
  receivedOn: string;
}

export type AsaasComparisonResult =
  | 'MATCH'
  | 'DIVERGENT'
  | 'NOT_FOUND_AT_ASAAS'
  | 'NO_GATEWAY_LINK'
  | 'ASAAS_UNAVAILABLE';

export interface AsaasComparisonField {
  /** value · originalValue · discount · dueDate · originalDueDate · status */
  key: string;
  /** CENTS · DATE · TEXT */
  kind: 'CENTS' | 'DATE' | 'TEXT';
  local: string | null;
  asaas: string | null;
  divergent: boolean;
}

export interface AsaasComparison {
  chargeId: string;
  rentalId: string;
  companyId: string;
  externalId: string | null;
  result: AsaasComparisonResult;
  message: string;
  /** yyyy-MM-dd */
  comparedOn: string;
  fields: AsaasComparisonField[];
}

export interface AdminChargeActionResult {
  chargeId: string;
  action: 'RECEIVED_OUTSIDE' | 'RETRY';
  outcome: string;
  status: string | null;
  done: boolean;
  hint: string | null;
  /**
   * Só no `RETRIED` do "Tentar de novo": `true` = o Asaas já tinha a cobrança e ela foi adotada,
   * `false` = gerada agora. Ausente num servidor anterior a este campo.
   */
  adoptedExisting?: boolean;
}

export interface DriverNameCorrectionResult {
  driverId: string;
  companyId: string;
  name: string;
  userUpdated: boolean;
  asaasCustomerLinked: boolean;
}

export interface AsaasCustomerSyncResult {
  driverId: string;
  companyId: string;
  customerId: string;
  result: 'UPDATED' | 'REJECTED' | 'UNAVAILABLE';
  message: string;
  sentFields: string[];
  asaasName: string | null;
}

/**
 * "Cancelar cobrança" (só Dono, `POST /v1/admin/charges/{id}/cancel`). Motivo e confirmação
 * são obrigatórios apenas quando a cobrança está vencida; o servidor confere de novo.
 */
export interface AdminCancelChargeRequest {
  companyId: string;
  reason?: AdminActionReason | null;
  note?: string | null;
  /** Os 8 primeiros caracteres do id da cobrança (sem diferenciar maiúsculas). */
  confirmation?: string | null;
}

export type AdminCancelChargeOutcome =
  | 'CANCELED_AT_GATEWAY'
  | 'CANCELED_ALREADY_GONE'
  | 'CANCELED_NO_GATEWAY_LINK'
  | 'ALREADY_PAID_AT_GATEWAY'
  | 'GATEWAY_FAILED';

export interface AdminCancelChargeResult {
  chargeId: string;
  outcome: AdminCancelChargeOutcome;
  status: string | null;
  /** true só quando a linha local virou CANCELADA. */
  canceled: boolean;
  /** true quando o Asaas falhou e a remoção ficou agendada na varredura. */
  retryQueued: boolean;
  gatewayFailure: string | null;
  hint: string | null;
}
