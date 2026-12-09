import type { CompanyHealth, CompanyHealthReason } from './admin-home.types';
import type { ActivityItem, CompanyEngagement } from './admin-segments.types';
import type { PagedResponse } from './paged.types';
/**
 * DTO shapes for the /admin/companies endpoints.
 *
 * Backend serializes Java records verbatim, so keys are exact copies of the
 * record component names on the server side. Don't invent new keys — see
 * `paged-response-shape.md`.
 */

export type AdminCompanyStatus = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';

export type AdminCompanySubscriptionStatus =
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'EXPIRED'
  /** Programa de parceiros (V181): plano dado pelo admin, sem cobrança. */
  | 'PARTNER';

export interface AdminCompanyListItem {
  id: string;
  name: string;
  documentMasked: string | null;
  planCode: string | null;
  planName: string | null;
  subscriptionStatus: AdminCompanySubscriptionStatus | null;
  billingCycle: string | null;
  status: AdminCompanyStatus;
  active: boolean;
  memberCount: number;
  createdAt: string | null;
  /**
   * Fim do teste da assinatura mais recente. O status TRIALING sozinho não diz se o
   * teste ainda vale — o vencido continua TRIALING no banco. Opcional para tolerar um
   * backend que ainda não manda o campo.
   */
  trialEndsAt?: string | null;
  /**
   * Empresa INTERNA — fica fora das metricas da plataforma, e CONTINUA
   * aparecendo nesta listagem. Vem na listagem de proposito: sao sete
   * internas em trinta, e o dono confere as sete numa passada.
   */
  internal: boolean;
  /** Admin v2 — nome do dono da empresa. */
  ownerName?: string | null;
  /**
   * Admin v2 (D1) — telefone do dono, SO mascarado pelo servidor
   * ("(11) •••••-4321"); nulo = sem telefone. O numero inteiro so pela revelacao auditada.
   */
  ownerPhoneMasked?: string | null;
  /** FEAT-0480 — cidade/UF do cadastro; nulos quando não preenchidos. */
  city?: string | null;
  uf?: string | null;
  /**
   * FEAT-0480 — valor GERIDO no mês corrente, em centavos: volume das cobranças de
   * ALUGUEL que vencem no mês (mês pelo vencimento). 0 = empresa sem cobrança.
   */
  managedMonthCents?: number | null;
  /** FEAT-0480 — MRR de tabela, em centavos; 0 sem assinatura vigente. */
  mrrCents?: number | null;
  /** Admin home v2 (B6) — veículos não vendidos. Opcional: backend anterior não manda. */
  vehicleCount?: number;
  /** Admin home v2 (B6) — linhas de motorista. */
  driverCount?: number;
  /** Admin home v2 (B6) — maior `last_seen_at` dos membros ativos (instante); nulo = nunca visto. */
  lastAccessAt?: string | null;
  /** Admin home v2 (B6) — ações dos membros em 30 dias (sem sessão de suporte). */
  actions30d?: number;
  /** Admin home v2 (B6) — horas com acesso dos membros em 30 dias (0 antes da captura). */
  accessHours30d?: number;
  /** Admin home v2 (B6) — cobrado do plano atual (centavos/mês); nulo = ativa sem valor cobrado; 0 = não paga. */
  mrrRealCents?: number | null;
  /** Admin home v2 (B6) — saúde pela definição <D-DEFS>. */
  health?: CompanyHealth;
  healthReason?: CompanyHealthReason;
  /** Segmentos (18/11/2026): segmento, sinais, prazo e próxima ação. Opcional: backend anterior não manda. */
  engagement?: CompanyEngagement | null;
  /** Rastreio de canal: de onde a empresa veio. Nulo/ausente = sem origem registrada. */
  acquisition?: CompanyAcquisition | null;
}

export interface AdminCompanySubscriptionSnapshot {
  id: string;
  planCode: string | null;
  planName: string | null;
  status: AdminCompanySubscriptionStatus | null;
  billingCycle: string | null;
  gateway: string | null;
  externalIdMasked: string | null;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextBillingDate: string | null;
  cancelAtPeriodEnd: boolean | null;
  /** FEAT-0480 — preço de tabela no ciclo (centavos); nulo sem plano. */
  listPriceCents?: number | null;
  /** FEAT-0480 — cobrado no último pagamento confirmado; nulo sem pagamento. Zero é cupom de 100%. */
  chargedCents?: number | null;
  /** FEAT-0480 — tabela menos cobrado (mín. 0); nulo se um dos dois é nulo. */
  discountCents?: number | null;
  /** FEAT-0480 — DERIVADO, só Stripe; nulo nos demais casos. */
  paymentMethod?: 'PIX' | 'CARD' | null;
  /**
   * Teto de veículos do PLANO, sem bônus (01/12/2026). `null` = plano sem teto (ou sem plano);
   * ausente (`undefined`) = backend anterior ao campo.
   */
  vehicleLimit?: number | null;
}

export interface AdminCompanyMember {
  userId: string;
  name: string;
  email: string;
  role: string;
  status: string;
  /** Admin v2 (D1) — so mascarado; nulo = sem telefone. */
  phoneMasked?: string | null;
  /** FEAT-0480 — última requisição autenticada; esparso: nulo = sem registro, não "nunca acessou". */
  lastSeenAt?: string | null;
}

export interface AdminCompanyMonthlyManaged {
  /** `yyyy-MM`. */
  month: string;
  managedCents: number;
}

/**
 * FEAT-0480 — financeiro do mês (centavos; só cobranças de ALUGUEL, mês pelo vencimento,
 * sem canceladas/estornadas/liberadas) e série de 6 meses, do mais antigo ao corrente.
 */
export interface AdminCompanyFinance {
  month: string;
  managedMonthCents: number;
  receivedMonthCents: number;
  overdueMonthCents: number;
  managedSeries: AdminCompanyMonthlyManaged[];
}

export interface AdminCompanyChargeIntegrationSnapshot {
  connected: boolean;
  provider: string | null;
  environment: string | null;
  webhookAutoConfigured: boolean;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
}

/**
 * Consolidado operacional de UMA empresa (`operations` no detalhe do admin).
 *
 * O backend NUNCA devolve `operations` null: empresa sem operação vem com
 * zeros. Todos os contadores são inteiros; todo campo `*Cents` está em
 * CENTAVOS e deve ser formatado com `formatBRL`.
 */
export interface AdminCompanyOperationsRentals {
  total: number;
  /** Aluguéis com `status = ACTIVE`. */
  activeTotal: number;
  /** Aluguéis com `status <> CANCELED` — o que virou negócio. */
  closedTotal: number;
  /** Valor CONTRATADO: soma de `total_amount` dos não cancelados. */
  closedAmountCents: number;
  completedTotal: number;
  completedAmountCents: number;
  canceledTotal: number;
  /**
   * Valor RECEBIDO: soma das cobranças com `status = PAID`. Diverge de
   * `closedAmountCents` por natureza — contratado ≠ recebido.
   */
  paidAmountCents: number;
}

/** Contratos = `rental_documents.kind = CONTRACT` (não existe tabela própria). */
export interface AdminCompanyOperationsContracts {
  total: number;
  /** Produzidos pelo backend, em oposição aos anexados manualmente. */
  generatedTotal: number;
  /** Subconjunto de `total`: assinatura digital concluída. Papel não entra. */
  signedTotal: number;
}

export interface AdminCompanyOperationsVehicles {
  total: number;
  /** Exclui `status = INACTIVE` (arquivados). */
  activeTotal: number;
}

export interface AdminCompanyOperationsDrivers {
  total: number;
  workingTotal: number;
}

export interface AdminCompanyOperationsFines {
  total: number;
  pendingTotal: number;
  /** Soma das NÃO canceladas — a quantidade conta tudo, o dinheiro não. */
  amountCents: number;
}

export interface AdminCompanyOperationsMaintenances {
  total: number;
  /** Soma das NÃO canceladas — a quantidade conta tudo, o dinheiro não. */
  costCents: number;
}

/**
 * Uma venda VIGENTE de veículo da empresa (FEAT-0075 · `SaleItemDto`).
 *
 * LGPD: `buyerName` é dado de terceiro e `authorName` identifica o operador.
 * Ambos vão para a TELA do admin e para lugar nenhum além dela — nunca para
 * `console`, log do browser ou telemetria.
 */
export interface AdminCompanySaleItem {
  vehicleId: string;
  /** Na prática nunca nulo: apagar o veículo apaga a venda (CASCADE na V74). */
  vehiclePlate: string | null;
  buyerName: string | null;
  /** `yyyy-MM-dd` (LocalDate). */
  saleDate: string | null;
  /** Centavos, como todo valor monetário do domínio. */
  saleValueCents: number;
  /** Nulo quando o autor foi excluído (SET NULL na V74). */
  authorName: string | null;
  createdAt: string | null;
}

/** Estado de um evento da trilha de desfazimento (`SaleUndoItemDto.state`). */
export type AdminCompanySaleUndoState = 'ACTIVE' | 'UNDO_REFUSED';

/**
 * Um desfazimento — ou uma RECUSA de desfazimento — da trilha append-only
 * (`SaleUndoItemDto`). `UNDO_REFUSED` é registrado de propósito: é o único
 * rastro de que alguém tentou recuperar a vaga do plano e não conseguiu.
 */
export interface AdminCompanySaleUndoItem {
  vehicleId: string;
  /** Nulo se o veículo foi excluído depois — a trilha não tem FK e sobrevive. */
  vehiclePlate: string | null;
  state: AdminCompanySaleUndoState;
  reason: string | null;
  authorName: string | null;
  createdAt: string | null;
}

/** Vendas da empresa. Sem venda: listas vazias, nunca `null` (contrato). */
export interface AdminCompanyOperationsSales {
  sales: AdminCompanySaleItem[];
  undos: AdminCompanySaleUndoItem[];
}

export interface AdminCompanyOperations {
  rentals: AdminCompanyOperationsRentals;
  contracts: AdminCompanyOperationsContracts;
  vehicles: AdminCompanyOperationsVehicles;
  drivers: AdminCompanyOperationsDrivers;
  fines: AdminCompanyOperationsFines;
  maintenances: AdminCompanyOperationsMaintenances;
  sales: AdminCompanyOperationsSales;
}

/**
 * Dados cadastrais da empresa (FIX-0244 · `CompanyRegistrationDto`) — as onze
 * colunas que a V52 acrescentou a `companies`.
 *
 * O BLOCO vem sempre presente (o backend normaliza nulo para vazio no
 * construtor do record), mas CADA CAMPO é nulável: a V52 é aditiva e nenhuma
 * empresa anterior a ela tem linha preenchida. A tela mostra "—" e não pode
 * parecer quebrada com isso.
 *
 * LGPD: `phone`, `email` e `representativeName` são dado pessoal. Exibi-los ao
 * admin de PLATAFORMA é decisão de produto (é o canal do suporte); isso NÃO
 * libera log — nada daqui pode ir para `console` nem para trilha de auditoria.
 */
export interface AdminCompanyRegistration {
  /** DADO PESSOAL (LGPD). Fora de log. */
  phone: string | null;
  /** DADO PESSOAL (LGPD). Fora de log. */
  email: string | null;
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  addressDistrict: string | null;
  addressCep: string | null;
  addressCity: string | null;
  addressUf: string | null;
  /** DADO PESSOAL de terceiro (LGPD). Fora de log. */
  representativeName: string | null;
  representativeRole: string | null;
}

export interface AdminCompanyDetail {
  id: string;
  name: string;
  documentMasked: string | null;
  status: AdminCompanyStatus;
  active: boolean;
  createdAt: string | null;
  modifiedAt: string | null;
  subscription: AdminCompanySubscriptionSnapshot | null;
  members: AdminCompanyMember[];
  chargeIntegration: AdminCompanyChargeIntegrationSnapshot | null;
  /** Sempre presente no contrato; campos individuais podem ser nulos. */
  registration: AdminCompanyRegistration;
  operations: AdminCompanyOperations;
  /** Empresa INTERNA — fora das metricas da plataforma. */
  internal: boolean;
  finance?: AdminCompanyFinance | null;
  /** Segmentos (18/11/2026): o mesmo `engagement` da lista. */
  engagement?: CompanyEngagement | null;
  /** Segmentos (18/11/2026): primeira página da atividade (`category=ALL`, 20 itens). */
  activity?: PagedResponse<ActivityItem> | null;
  /** Rastreio de canal: a mesma origem da lista. */
  acquisition?: CompanyAcquisition | null;
  /** Veículos bônus dados pelo admin (01/12/2026); nulo sem bônus. Opcional: backend anterior não envia. */
  vehicleBonus?: AdminVehicleBonus | null;
  /**
   * Veículos que ocupam vaga no teto: a MESMA contagem da trava de cadastro (não vendidos, ou
   * vendidos ainda alugados; arquivados contam). Ausente em backend anterior ao campo.
   */
  vehicleSlotsUsed?: number;
}

/**
 * Veículos a mais por cima do teto do plano, dados pelo admin da plataforma. Soma ao plano e continua
 * somando se a empresa mudar de plano. `endsAt` nulo = vale até alguém tirar.
 */
export interface AdminVehicleBonus {
  quantity: number;
  /** `yyyy-MM-dd` (último dia em que vale) ou nulo. */
  endsAt: string | null;
  reason: string | null;
  grantedAt: string | null;
  /** Falso depois de `endsAt`: o registro fica, o limite volta ao do plano. */
  active: boolean;
}

/**
 * Origem de aquisicao da empresa (`company_acquisitions`): o primeiro toque com
 * canal/meio do link marcado (ou o site de onde a pessoa chegou) e o codigo de
 * indicacao. Qualquer campo pode faltar; empresa sem origem vem com `acquisition` nulo.
 */
export interface CompanyAcquisition {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  referralCode: string | null;
  /** ISO-8601; quando o navegador viu o primeiro toque. */
  firstSeenAt: string | null;
}
