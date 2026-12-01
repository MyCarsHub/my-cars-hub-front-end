export type AsaasEnvironment = 'SANDBOX' | 'PRODUCTION';

/**
 * Veredito do webhook, vindo do backend. Distingue "sem conexão" de "conectado,
 * mas com o webhook quebrado" — o booleano `webhookAutoConfigured` não consegue.
 */
export type AsaasWebhookStatus = 'NOT_CONNECTED' | 'REGISTERED' | 'FAILED';

/**
 * Uma das chaves guardadas (uma por ambiente). Só vem para o PLATFORM_ADMIN, dentro
 * de `environments`; nunca carrega a chave em si.
 */
export interface AsaasEnvironmentCredential {
  environment: AsaasEnvironment;
  active: boolean;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  webhookAutoConfigured: boolean;
  webhookStatus: AsaasWebhookStatus;
  webhookFailureReason: string | null;
}

export interface AsaasIntegrationStatus {
  connected: boolean;
  /** Ambiente da chave ATIVA (a que o fluxo de cobrança usa). */
  environment: AsaasEnvironment | null;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  /**
   * True when the backend was able to auto-register the webhook in Asaas
   * during connect (no manual webhook-token entry required from the user).
   */
  webhookAutoConfigured?: boolean;
  /**
   * Fonte da verdade sobre o webhook. Opcional por tolerância a respostas
   * antigas: sem ele a tela cai em `webhookAutoConfigured`.
   */
  webhookStatus?: AsaasWebhookStatus;
  /**
   * Motivo da última recusa do Asaas. `null` com `webhookStatus = 'FAILED'` é
   * "não sabemos" (linha anterior ao registro do motivo) — a tela não inventa um.
   */
  webhookFailureReason?: string | null;
  /** Só PLATFORM_ADMIN (ausente para o resto): qual chave está ativa, `null` se nenhuma. */
  activeEnvironment?: AsaasEnvironment | null;
  /** Só PLATFORM_ADMIN: as chaves guardadas, uma por ambiente. */
  environments?: AsaasEnvironmentCredential[];
  /**
   * V170 — card "Conta anterior". Ausente quando a empresa nunca trocou de conta (a resposta
   * das demais empresas é a de antes).
   */
  previousAccount?: AsaasPreviousAccount;
}

/** V170 — `PREVIOUS` ainda atende aluguéis; `RETIRED` saiu sozinha (aparece por 30 dias). */
export type AsaasPreviousAccountStatus = 'PREVIOUS' | 'RETIRED';

/** V170 — `AsaasPreviousAccountDto`. Documento só mascarado; nunca a chave. */
export interface AsaasPreviousAccount {
  status: AsaasPreviousAccountStatus;
  environment: AsaasEnvironment;
  accountName: string | null;
  accountDocumentMasked: string | null;
  /** Quando virou a anterior (PREVIOUS) ou saiu (RETIRED); UTC sem sufixo. */
  statusChangedAt: string | null;
  /** Aluguéis que ainda cobram nela (0 quando RETIRED). */
  rentals: number;
  /** Cobranças em aberto nela (0 quando RETIRED). */
  openCharges: number;
  /** `yyyy-MM-dd`: último vencimento em aberto nela; `null` sem nenhum. */
  lastDueDate: string | null;
  /**
   * Saldo dela em centavos, lido com a chave DELA. `null` quando RETIRED, quando o Asaas não
   * respondeu a tempo ou para quem não é OWNER/MANAGER. Opcional: backend anterior não manda.
   */
  balanceCents?: number | null;
  /** Até 20 aluguéis que ainda cobram nela, mais antigos primeiro (`rentals` é o total). */
  rentalsPreview?: AsaasPreviousAccountRental[] | null;
}

/** Um aluguel que ainda cobra na conta anterior (`AsaasPreviousAccountDto.RentalItem`). */
export interface AsaasPreviousAccountRental {
  /** UUID do aluguel. */
  id: string;
  driverName: string | null;
  plate: string | null;
}

export interface ConnectAsaasRequest {
  accessToken: string;
  environment: AsaasEnvironment;
  /**
   * V170 — segunda chamada da troca de conta: confirma que a chave é de OUTRA conta. Ausente na
   * primeira (o servidor responde 409 `ASAAS_ACCOUNT_CHANGE_NEEDS_CONFIRMATION` com os números).
   */
  confirmAccountChange?: boolean;
}

/** V170 — `AsaasAccountChangeDto`: o que a folha de confirmação da troca de conta mostra. */
export interface AsaasAccountChange {
  currentAccountName: string | null;
  currentAccountDocumentMasked: string | null;
  newAccountName: string | null;
  newAccountDocumentMasked: string | null;
  rentalsStaying: number;
  openCharges: number;
  /** `yyyy-MM-dd` ou `null`. */
  lastDueDate: string | null;
  /** `null` quando o Asaas não respondeu. */
  currentBalanceCents: number | null;
}

/** V170 — corpo do 409 de confirmação (`AsaasAccountChangeConflictDto`). */
export interface AsaasAccountChangeConflict {
  code: string;
  message: string | null;
  accountChange: AsaasAccountChange | null;
}

/** V170 — códigos dos 409 da troca de conta (`POST .../asaas`). */
export const ASAAS_ACCOUNT_CODES = {
  needsConfirmation: 'ASAAS_ACCOUNT_CHANGE_NEEDS_CONFIRMATION',
  previousStillOpen: 'ASAAS_PREVIOUS_ACCOUNT_STILL_OPEN',
  checkInconclusive: 'ASAAS_ACCOUNT_CHECK_INCONCLUSIVE',
  openCharges: 'ASAAS_ACCOUNT_CHANGE_OPEN_CHARGES',
  concurrentChange: 'ASAAS_CONCURRENT_CHANGE',
} as const;

/** V170 — `RentalAsaasAccountDto`: em qual conta Asaas o aluguel recebe. */
export type RentalAsaasAccountKind = 'CURRENT' | 'PREVIOUS' | 'RETIRED';

export interface RentalAsaasAccount {
  /** Só mostrar a linha quando `true`: com uma conta só, é sempre a atual. */
  companyHasTwoAccounts: boolean;
  account: RentalAsaasAccountKind;
  accountName: string | null;
  accountDocumentMasked: string | null;
}

/** Códigos do `PUT .../active-environment` (corpo `code` do erro). */
export const ASAAS_SWITCH_CODES = {
  adminOnly: 'ASAAS_SWITCH_ADMIN_ONLY',
  openCharges: 'ASAAS_SWITCH_OPEN_CHARGES',
  targetNotConnected: 'ASAAS_SWITCH_TARGET_NOT_CONNECTED',
  concurrentChange: 'ASAAS_CONCURRENT_CHANGE',
} as const;

/* ------------------------------------------------------------------------------------------
 * GET .../asaas/overview — só leitura (contrato de 26/11, `2026-11-26_SPEC_integracao-asaas-pagina.md`).
 * Valores em centavos. Qualquer campo pode vir `null` quando não há dado: a tela esconde,
 * nunca inventa.
 * ---------------------------------------------------------------------------------------- */

/** Taxas da conta, como o Asaas informa. Campo `null` = o Asaas não informou. */
export interface AsaasFees {
  pixFixedCents: number | null;
  boletoFixedCents: number | null;
  cardPercent: number | null;
  cardFixedCents: number | null;
}

/**
 * O que vem do próprio Asaas (com a chave ativa). Numa falha parcial (uma leitura caiu ou passou
 * do tempo) o bloco guarda o que chegou e `asaasError` vem `UNAVAILABLE`: saldo, nome, documento
 * e cada taxa podem ser `null` independentemente. `null` inteiro só quando nada chegou.
 */
export interface AsaasAccountInfo {
  accountName: string | null;
  cpfCnpjMasked: string | null;
  balanceCents: number | null;
  fees: AsaasFees | null;
}

/** Por que o bloco `asaas` veio `null`. */
export type AsaasOverviewError = 'UNAVAILABLE' | 'UNAUTHORIZED';

/** Mês corrente no fuso do negócio; só cobranças que foram ao Asaas. */
export interface AsaasMonthSummary {
  sentCount: number;
  sentCents: number;
  paidCount: number;
  paidCents: number;
  overdueCount: number;
  overdueCents: number;
  /** Pagas pela confirmação do Asaas (webhook/sync), não marcadas à mão. */
  autoSettledCount: number;
  /** Sempre `null` hoje (o `netValue` do Asaas não é guardado); a linha "Pagas em …" some. */
  feesPaidCents: number | null;
}

/** A mesma régua da trava de troca de ambiente. */
export interface AsaasOpenCharges {
  charges: number;
  rentals: number;
}

export interface AsaasReceipt {
  /** `yyyy-MM-dd`. */
  paidAt: string;
  driverName: string | null;
  plate: string | null;
  /** "Semana 3", "Caução", "Acordo 1/3"… */
  chargeLabel: string | null;
  /**
   * Sempre `null` hoje: nenhuma coluna guarda a forma de pagamento usada. A tela não mostra
   * forma nenhuma (nem "Pix" presumido) enquanto o dado não existir.
   */
  method: string | null;
  amountCents: number;
  /** UUID do aluguel. */
  rentalId: string | null;
}

export interface AsaasOverview {
  asaas: AsaasAccountInfo | null;
  asaasError: AsaasOverviewError | null;
  month: AsaasMonthSummary | null;
  /**
   * Último aviso de pagamento do Asaas processado, horário de parede de Brasília SEM fuso
   * (`2026-11-26T11:22:00`): lido como texto, nunca convertido. `null` se nunca.
   */
  lastPaymentNoticeAt: string | null;
  /**
   * Pagamentos confirmados no Asaas ainda sem baixa. `null` sempre que o webhook não está
   * REGISTERED (aviso que não chegou não se conta) — então o aviso parado não tem número.
   */
  awaitingSettlementCount: number | null;
  openCharges: AsaasOpenCharges | null;
  /** Últimas pagas via Asaas, mais recente primeiro. */
  recentReceipts: AsaasReceipt[] | null;
}
