/**
 * Livro de extras da assinatura no admin (FEAT-0604 no back end, FEAT-0609 aqui):
 * `GET /v1/admin/billing/extra-charges` e as três resoluções de uma linha.
 * Datas são `LocalDateTime` em UTC sem sufixo (ler com `parseServerTime`).
 */

/** Tipo do extra cobrado na fatura da assinatura. */
export type ExtraChargeKind =
  | 'FINES_FREQUENCY_MONTHLY'
  | 'FINES_FREQUENCY_BIWEEKLY'
  | 'FINES_FREQUENCY_WEEKLY'
  | 'FINES_MANUAL_LOOKUP';

/**
 * Situação de uma linha que pede conferência: FAILED = fila morta (nunca confirmada no Stripe,
 * pode haver item órfão lá); POSTED = o item está no Stripe e a conferência se esgotou.
 */
export type ExtraChargeAttentionStatus = 'FAILED' | 'POSTED';

export type ExtraChargeAction = 'ADOPT' | 'WITHDRAW' | 'CANCEL';

/** Por que o envio parou: desligado (chave de emergência ou Stripe sem chave) ou atrasado. */
export type ExtraChargePosterStaleReason = 'KILL_SWITCH' | 'NO_STRIPE_KEY' | 'NO_RECENT_RUN';

export interface ExtraChargeRow {
  id: string;
  companyId: string;
  companyName: string | null;
  /** `string` além da união: um tipo novo no servidor não pode quebrar a tela. */
  kind: ExtraChargeKind | string;
  /** Primeiro dia do mês, `YYYY-MM-DD`. */
  periodMonth: string;
  quantity: number;
  unitCents: number;
  amountCents: number;
  status: ExtraChargeAttentionStatus | string;
  /** Última falha registrada (`MAX_ATTEMPTS:...`, `STRIPE_REJECTED:...`). */
  reason: string | null;
  attempts: number;
  stripeInvoiceItemId: string | null;
  stripeSubscriptionId: string | null;
  createdDate: string | null;
  postedAt: string | null;
  closedAt: string | null;
  alertedAt: string | null;
  /** O que cabe na linha; a tela só mostra estas ações. */
  actions: (ExtraChargeAction | string)[];
}

/** Batimento do job que leva o livro ao Stripe. */
export interface ExtraChargePoster {
  lastRunAt: string | null;
  lastOk: boolean;
  lastOkAt: string | null;
  /** Contagens da última passada (`lancados=3 faturados=2 ...`) ou `ERRO:<Classe>`. */
  lastSummary: string | null;
  stale: boolean;
  staleReason: ExtraChargePosterStaleReason | string | null;
}

export interface ExtraChargeAttention {
  /** Mais antigas primeiro, até 200. */
  rows: ExtraChargeRow[];
  /** `null` antes da primeira passada do job (ligado). */
  poster: ExtraChargePoster | null;
}

export interface ExtraChargeResolution {
  id: string;
  action: ExtraChargeAction | string;
  fromStatus: string;
  /** POSTED (adoção de item pendente) | INVOICED | CANCELED. */
  toStatus: string;
  /** O que o Stripe disse ao reler, antes da ação: PENDING | INVOICED | GONE | NONE. */
  stripeState: string;
  stripeInvoiceItemId: string | null;
  amountCents: number;
}
