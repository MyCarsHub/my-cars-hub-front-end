/**
 * Notas fiscais (NFS-e) da assinatura, fase 1: o Dono emite no Emissor Nacional e anexa o PDF
 * aqui. Contrato de `GET/POST /v1/admin/service-invoices/**` (só ADMIN).
 */

/** Filtro da lista: as que faltam emitir, as enviadas ou todas. */
export type ServiceInvoiceFilter = 'PENDING' | 'SENT' | 'ALL';

/**
 * Situação da linha. `PENDING` = fatura paga sem nota; `SAVED` = PDF anexado e não enviado;
 * `SENT` = enviada à locadora; `CANCELLED` = marcada como cancelada. Valor novo do servidor
 * cai no rótulo humanizado em vez de sumir.
 */
export type ServiceInvoiceStatus = 'PENDING' | 'SAVED' | 'SENT' | 'CANCELLED' | (string & {});

/** Quem produziu a nota. Só `MANUAL` existe na fase 1; `STRIPE_APP` fica reservado. */
export type ServiceInvoiceSource = 'MANUAL' | 'STRIPE_APP' | (string & {});

export interface ServiceInvoiceSummary {
  pendingCount: number;
  pendingAmountCents: number;
  sentThisMonthCount: number;
}

export interface ServiceInvoiceItem {
  /** Id do pagamento (`platform_payments`): é a chave de todas as ações. */
  paymentId: string;
  companyId: string;
  companyName: string;
  documentType: 'CPF' | 'CNPJ' | (string & {}) | null;
  planName: string | null;
  paidAt: string | null;
  amountCents: number;
  /** Número da fatura na Stripe. */
  invoiceNumber: string | null;
  /** Id da fatura na Stripe (`in_...`): abre a fatura no painel da Stripe. */
  stripeInvoiceId: string | null;
  /** O cadastro da empresa não tem endereço: sem ele a nota não pode ser emitida. */
  missingAddress: boolean;
  status: ServiceInvoiceStatus;
  /** Número da nota que o Dono digitou (opcional). */
  noteNumber: string | null;
  sentAt: string | null;
  sentTo: string | null;
  source: ServiceInvoiceSource | null;
}

export interface ServiceInvoiceList {
  summary: ServiceInvoiceSummary;
  items: ServiceInvoiceItem[];
}

/** Os campos que o Dono copia para o Emissor Nacional. O documento vem completo (auditado). */
export interface ServiceInvoiceIssueData {
  companyName: string;
  /** CPF ou CNPJ completo e formatado. */
  document: string | null;
  /** Endereço numa linha; `null` com `missingAddress` quando o cadastro não tem. */
  address: string | null;
  missingAddress: boolean;
  serviceDescription: string;
  amountCents: number;
  /** Para onde a nota vai; `null` quando a empresa não tem e-mail nem dono com e-mail. */
  recipientEmail: string | null;
}

/** Resposta dos endpoints que devolvem a signed URL curta do PDF. */
export interface ServiceInvoicePdfUrl {
  url: string;
}
