/**
 * Statuses the frontend knows how to render. Anything else is still accepted
 * at runtime (see `SubscriptionStatus`) so a new backend status degrades to a
 * neutral pill instead of blanking the UI.
 *
 * `PENDING` / `INCOMPLETE` are NOT producible by the current backend — the
 * CHECK constraint of migration V8 allows only TRIALING / ACTIVE / PAST_DUE /
 * CANCELED / EXPIRED. They are kept deliberately as forward-compat: Stripe's
 * own subscription lifecycle has `incomplete`, so the day the webhook mapper
 * stops collapsing it, the UI already labels and colours it instead of falling
 * into "Status desconhecido". Cost is two dead `case` branches; the benefit is
 * never shipping an unlabelled status to a paying customer.
 */
export type KnownSubscriptionStatus =
  | 'PENDING'
  | 'INCOMPLETE'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'UNPAID'
  | 'PAUSED'
  | 'CANCELED'
  | 'EXPIRED';

/**
 * Open union: keeps autocomplete for the known set while forcing every
 * `switch` over a status to carry a `default` branch.
 */
export type SubscriptionStatus = KnownSubscriptionStatus | (string & {});

export type BillingCycle = 'MONTHLY' | 'YEARLY';

export type PlanPeriod = 'MONTHLY' | 'YEARLY';

export type PlanGateway = 'stripe' | 'abacate';

/**
 * Flat plan row from the backend — one row per (name, period, gateway) triple.
 * `code` is the fully qualified variant identifier (e.g. `PRO_MONTHLY_STRIPE`).
 */
export interface PlanResponse {
  id: string;
  code: string;
  name: string;
  period: PlanPeriod;
  price: number;
  vehicleLimit: number | null;
  /**
   * `driverLimit` NÃO existe mais nesta resposta (FEAT-0070): o teto de
   * motoristas virou guarda-corpo interno e o backend o removeu das projeções
   * públicas de plano — inclusive do `GET /v1/plans/findAll`, que é anônimo.
   * Reintroduzir o campo aqui é reintroduzir o vazamento.
   */
  trialDays: number;
  productExternalId: string | null;
  gateway: PlanGateway;
  /** V127 — "Sob consulta": contato, nunca checkout (hoje o ENTERPRISE). */
  contactOnly?: boolean;
  /**
   * V127 — o checkout aceita este plano agora. `false` num plano pago e não-contato
   * = "em breve" (o Price do Stripe ainda não foi configurado pelo dono).
   * Ausente (backend antigo) conta como comprável.
   */
  purchasable?: boolean;
  /**
   * Programa de parceiros (08/12/2026): desconto de quem chegou pelo link de um parceiro ativo.
   * Ausente/nulo = sem desconto. Ver `ReferralDiscount`.
   */
  referralDiscount?: ReferralDiscount | null;
}

/**
 * Desconto de indicação (08/12/2026): quem chega pelo link de um parceiro ativo ganha `percent`% no
 * 1º mês do plano MENSAL (decisão do dono). A tela só mostra nos preços mensais.
 */
export interface ReferralDiscount {
  percent: number;
  partnerName: string;
  monthlyOnly: boolean;
  firstMonthOnly: boolean;
}

/** Plano parceiro (08/12/2026): plano dado pelo admin, sem cobrança. Nulo = não é parceiro. */
export interface PartnerPlanInfo {
  planName: string;
  /** Teto do plano, sem o bônus. */
  vehicleLimit: number | null;
  /** Só no resumo: parceria agendada para o fim do período pago no cartão (UTC sem fuso). */
  startsAt?: string | null;
  /** Parceiro removido: o acesso de parceiro vale até aqui (7 dias), UTC sem fuso. */
  endsAt?: string | null;
}

export interface SubscriptionResponse {
  id: string;
  planCode: string;
  planName: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  externalId: string | null;
  /**
   * Checkout started but NOT paid. Must never be presented as the plan in
   * force — render it as "aguardando confirmação do pagamento" instead.
   * Optional: older backends omit it.
   */
  pendingPlanCode?: string | null;
  /** Plan the subscription drops to at the end of the paid period. */
  scheduledDowngradePlanCode?: string | null;
  /** ISO datetime when the scheduled downgrade takes effect. */
  scheduledDowngradeAt?: string | null;
  /** Plano pago menor ou troca de ciclo agendados. `planCode` segue o plano em vigor. */
  scheduledChangePlanCode?: string | null;
  scheduledChangeAt?: string | null;
}

export type GatewayOverride = PlanGateway;

export interface CheckoutRequest {
  planCode: string;
  gatewayOverride?: GatewayOverride;
}

export interface CheckoutResponse {
  redirectUrl: string;
  externalId: string;
}

/** Body of `POST /billing/downgrade`. Omit `planCode` to fall back to free. */
export interface DowngradeRequest {
  planCode?: string;
}

/**
 * `SCHEDULED` — takes effect at `effectiveAt` (end of the paid period).
 * `APPLIED`   — took effect NOW, `effectiveAt` is `null`. Only reachable from
 *               CANCELED / EXPIRED, where there is no paid period left to wait
 *               out: the account is put back on the free plan as ACTIVE
 *               immediately, which also unblocks access.
 */
export type SubscriptionChangeOutcome = 'SCHEDULED' | 'APPLIED' | 'NO_OP' | 'REACTIVATED';

/** Shared 200 shape of `POST /billing/downgrade` and `/billing/reactivate`. */
export interface SubscriptionChangeResponse {
  outcome: SubscriptionChangeOutcome;
  currentPlanCode: string | null;
  targetPlanCode: string | null;
  effectiveAt: string | null;
  message: string | null;
}

/**
 * `GET /billing/plan-change`: como este plano pode ser contratado por quem já tem
 * a assinatura. O servidor decide; a página só ramifica.
 */
export type PlanChangeMode = 'IN_PLACE' | 'SCHEDULED' | 'CHECKOUT' | 'BLOCKED';

export type PlanChangeReason =
  | 'NO_PAID_SUBSCRIPTION'
  | 'NOT_ACTIVE'
  | 'INTERVAL_CHANGE'
  | 'LOWER_PLAN'
  | 'ALREADY_ON_PLAN'
  | 'PLAN_NOT_AVAILABLE'
  | 'DOWNGRADE_SCHEDULED'
  | 'CANCELLATION_SCHEDULED'
  | 'DOWNGRADE_LOCKED_UNTIL_PAID'
  | 'PROVIDER_MISMATCH'
  | 'PIX_AUTOMATIC_DOES_NOT_COVER_PLAN'
  | 'PLAN_CHANGE_PAYMENT_CONFIRMING';

export interface PlanChangePreview {
  mode: PlanChangeMode;
  reasonCode: PlanChangeReason | null;
  /** Texto pronto para a tela quando `BLOCKED`. */
  message: string | null;
  currentPlanCode: string | null;
  planCode: string;
  planName: string;
  /** Estes, com exceção do preço de tabela, só vêm em `IN_PLACE` e `SCHEDULED`. */
  amountTodayCents: number | null;
  listAmountCents: number;
  nextChargeAt: string | null;
  nextAmountCents: number | null;
  /** `null` sem desconto ativo. */
  discountAfterChange: 'KEPT' | 'LOST' | null;
  vehicleCount: number | null;
  /** Teto do PLANO de destino, sem bônus. `null` também quando o plano de destino não tem teto. */
  targetVehicleLimit: number | null;
  /** Bônus de veículos que segue valendo no plano de destino (01/12/2026); nulo/ausente sem bônus. */
  targetVehicleBonus?: number | null;
  fleetOverLimit: boolean | null;
}

/** `POST /billing/plan-change` e `/undo`. O plano em vigor só muda quando a fatura nova é paga. */
export interface ScheduledPlanChange {
  outcome: 'SCHEDULED' | 'UNDONE' | 'NO_OP';
  currentPlanCode: string | null;
  planCode: string | null;
  planName: string | null;
  amountTodayCents: number;
  effectiveAt: string | null;
  nextAmountCents: number | null;
  message: string | null;
}

/** `APPLIED`, ou `NO_OP` no clique repetido: o plano já é o destino. */
export interface PlanUpgradeResponse {
  outcome: 'APPLIED' | 'NO_OP';
  planCode: string;
  planName: string;
  amountTodayCents: number;
  nextChargeAt: string | null;
  nextAmountCents: number | null;
  message: string | null;
}

/** Estado da página Assinatura, derivado do veredito de acesso no backend. */
export type BillingState =
  | 'PARTNER'
  | 'ACTIVE'
  | 'TRIALING'
  | 'TRIAL_EXPIRED'
  | 'PAST_DUE'
  | 'BLOCKED'
  | 'CANCELED'
  | 'NONE';

export type BillingAction =
  | 'PAY_NOW'
  | 'UPDATE_CARD'
  | 'CHANGE_PLAN'
  | 'CANCEL'
  | 'REACTIVATE'
  | 'UNDO_PLAN_CHANGE'
  | 'SUBSCRIBE';

/** Datas são LocalDateTime do servidor em UTC, sem sufixo de zona — leia com `parseServerTime`. */
export interface BillingSummary {
  state: BillingState;
  canManage: boolean;
  plan: {
    code: string;
    name: string;
    period: PlanPeriod;
    price: number;
    vehicleLimit: number | null;
    contactOnly: boolean;
  } | null;
  usage: {
    vehicles: number;
    /** Teto do PLANO, sem bônus. */
    vehicleLimit: number | null;
    /** Veículos bônus dados pelo admin que valem agora (01/12/2026); nulo/ausente sem bônus. */
    bonusVehicles?: number | null;
    /** Último dia do bônus (`yyyy-MM-dd`); nulo quando vale até o admin tirar. */
    bonusEndsAt?: string | null;
  };
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pendingPlanCode: string | null;
  scheduledDowngradePlanCode: string | null;
  scheduledDowngradeAt: string | null;
  scheduledChangePlanCode?: string | null;
  scheduledChangeAt?: string | null;
  /**
   * O que a próxima fatura vai cobrar, já com desconto ou mudança agendada. `null`
   * sem próxima cobrança, ou quando a Stripe não respondeu a tempo: aí não há valor
   * a afirmar, e o preço do plano não pode se passar por ele.
   */
  nextChargeAmountCents?: number | null;
  pastDueSince: string | null;
  graceEndsAt: string | null;
  amountDueCents: number | null;
  openInvoice: { ref: string; amountCents: number; createdAt: string | null; payUrl: string | null } | null;
  paymentMethod: { brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null } | null;
  lastFailure: { code: string | null; message: string; at: string | null } | null;
  invoices: BillingInvoice[];
  actions: BillingAction[];
  payWith: string[];
  providerDetailsAvailable: boolean;
  /**
   * A empresa não tem endereço no cadastro: sem ele não sai nota fiscal das faturas. Ausente em
   * servidor anterior à nota = sem aviso.
   */
  companyAddressMissing?: boolean;
  /** A empresa é parceira (08/12/2026): plano grátis, sem pagar nem trocar pela tela. */
  partner?: PartnerPlanInfo | null;
  /** Desconto de indicação que vale para esta empresa; ver `ReferralDiscount`. */
  referralDiscount?: ReferralDiscount | null;
  /** "O que você paga" (FEAT-0593). Ausente em servidor anterior = a página não desenha o card. */
  whatYouPay?: WhatYouPay | null;
  /** Pix Automático na assinatura. Ausente = desligado no servidor: a página não mostra nada dele. */
  pixAutomatic?: PixAutomatic | null;
}

/**
 * `OFF` paga com cartão. `ACTIVE` autorizado. `REVOKED` cancelado no banco. `REAUTHORIZE` o período do
 * plano mudou e a autorização não serve. `UNKNOWN` o Stripe não respondeu: nada a afirmar.
 */
export type PixAutomaticState = 'OFF' | 'ACTIVE' | 'REVOKED' | 'REAUTHORIZE' | 'UNKNOWN';

/** O banco está confirmando um pagamento da última fatura? */
export type PaymentConfirmation = 'NONE' | 'IN_PROGRESS' | 'UNKNOWN';

export interface PixAutomatic {
  /** O dono pode autorizar agora, pela primeira vez ou de novo. */
  available: boolean;
  /** É a forma de pagamento da assinatura. */
  current: boolean;
  state: PixAutomaticState;
  /** Máximo por cobrança já autorizado. */
  maxAmountCents: number | null;
  /** Máximo que uma autorização nova vai pedir no banco. */
  offerMaxAmountCents: number | null;
  schedule: 'monthly' | 'yearly' | null;
  /** O período já autorizado no banco. */
  authorizedSchedule: 'monthly' | 'yearly' | null;
  /**
   * Renovação em confirmação no banco (3 a 7 dias); não é atraso. Pode vir com `OFF`: o cliente voltou
   * ao cartão no meio da confirmação. Falso também quando não deu para ler: veja `paymentConfirmation`.
   */
  paymentInProgress: boolean;
  /** Ausente em servidor anterior. `UNKNOWN`: o banco pode estar debitando, então ninguém é chamado a pagar. */
  paymentConfirmation?: PaymentConfirmation;
  /**
   * Por que `available` é falso, com os códigos do 409 da autorização. Nulo quando está disponível ou
   * quando quem olha não é o dono.
   */
  unavailableReason: string | null;
  /** A mudança de plano marcada não cabe na autorização: a renovação vai falhar. */
  scheduledPlanNotCovered: boolean;
  /** A próxima cobrança passa do máximo e vai falhar. */
  nextChargeAboveLimit: boolean;
}

export type ChargeLineKind =
  | 'PLAN'
  | 'VEHICLE_BONUS'
  | 'FINES_FREQUENCY_MONTHLY'
  | 'FINES_FREQUENCY_BIWEEKLY'
  | 'FINES_FREQUENCY_WEEKLY'
  | 'FINES_MANUAL_LOOKUP'
  | 'DISCOUNT'
  | 'ADJUSTMENT'
  | (string & {});

/** Uma linha de "O que você paga"; `amountCents` negativo é desconto. */
export interface ChargeLine {
  kind: ChargeLineKind;
  label: string | null;
  quantity: number | null;
  /** Preço unitário; `null` quando as unidades tiveram preços diferentes. */
  unitCents: number | null;
  amountCents: number;
  /** Só na linha DISCOUNT: o cupom que a explica, quando o histórico do Stripe o conhece. */
  discount?: DiscountDetail | null;
}

/**
 * O cupom da linha DISCOUNT (FEAT-0608). Cada campo pode faltar: `percentOff` ou `amountOffCents`
 * (um ou outro); `durationInMonths` nulo em cupom "para sempre" ou "uma vez"; `monthsRemaining`
 * conta a próxima fatura e é nulo quando o cupom vale para sempre.
 */
export interface DiscountDetail {
  couponCode: string | null;
  percentOff: number | null;
  amountOffCents: number | null;
  durationInMonths: number | null;
  monthsRemaining: number | null;
}

/**
 * `totalCents` é o total da próxima cobrança. `null` = sem próxima cobrança ou o Stripe não soube
 * dizer: a tela mostra "a confirmar", nunca o preço do plano no lugar.
 */
export interface WhatYouPay {
  lines: ChargeLine[];
  totalCents: number | null;
  /**
   * Por que `totalCents` veio nulo, quando o servidor diz (campo opcional, chegando no back-end):
   * `NO_NEXT_CHARGE` não há próxima cobrança; `PREVIEW_FAILED` o Stripe não soube dizer.
   */
  totalReason?: 'NO_NEXT_CHARGE' | 'PREVIEW_FAILED' | null;
  paidExtras: { available: boolean; unavailableReason: string | null };
}

/** Uma linha da fatura no Stripe, com o texto do próprio Stripe. */
export interface BillingInvoiceLine {
  kind: ChargeLineKind | 'OTHER';
  description: string | null;
  quantity: number | null;
  amountCents: number;
}

export interface BillingInvoice {
  ref: string;
  number: string | null;
  createdAt: string | null;
  amountCents: number;
  status: 'PAID' | 'OPEN' | 'VOID' | 'UNCOLLECTIBLE' | (string & {});
  cardBrand: string | null;
  cardLast4: string | null;
  pdfUrl: string | null;
  hostedUrl: string | null;
  /**
   * Há nota fiscal (NFS-e) desta fatura para baixar: anexada, não cancelada. Ausente em servidor
   * anterior à nota = sem botão "Nota".
   */
  serviceInvoiceAvailable?: boolean;
  /** Why there is no note to download. Absent on an older server, which does not say which it is. */
  serviceInvoiceState?: 'NOT_ISSUED' | 'AVAILABLE' | 'CANCELLED' | (string & {});
  /** Itens da fatura (FEAT-0593). Ausente em servidor anterior = a folha mostra só o total. */
  lines?: BillingInvoiceLine[];
}

/**
 * `POST /billing/open-invoice/pix` — the Pix of the subscription's OPEN invoice.
 * Re-opening while the code is alive returns the same code (idempotent). Errors:
 * 409 no open invoice, 403 read-only/non-owner, 429 too many codes, 404 Pix off.
 */
export interface SubscriptionPix {
  attemptId: string;
  status: 'PENDING';
  /** The EMV "copia e cola" string. */
  payload: string;
  /** PNG of the QR code, base64 without the `data:` prefix. `null` when the server could not fetch it. */
  qrCodeBase64: string | null;
  /** ISO instant (with `Z`) when the code stops being accepted. */
  expiresAt: string;
  amountCents: number;
  /** Stripe's own instructions page — the fallback when there is no QR image. */
  hostedInstructionsUrl: string | null;
}

export type SubscriptionPixStatusCode =
  | 'PENDING'
  | 'SUCCEEDED'
  | 'SETTLED'
  | 'EXPIRED'
  | 'CANCELED'
  | 'REFUNDING'
  | 'REFUNDED';

/**
 * `GET /billing/open-invoice/pix/{attemptId}` — reads our database; the server
 * re-checks Stripe itself (throttled), so asking again IS the "Já paguei".
 */
export interface SubscriptionPixStatus {
  attemptId: string;
  status: SubscriptionPixStatusCode;
  expiresAt: string;
  amountCents: number;
  /** The paid invoice already restored access (the `invoice.paid` funnel ran). */
  accessReleased: boolean;
}
