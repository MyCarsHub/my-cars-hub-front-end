/**
 * Programa de parceiros (08/12/2026). Contrato de `GET/POST/PUT/DELETE /v1/admin/partners`.
 *
 * Parceiro é uma locadora cliente que usa um plano de graça (status de assinatura `PARTNER`) e tem
 * um link próprio de indicação. Só o admin vê os números; o parceiro só tem o link.
 */

/** O que o link de um parceiro trouxe. Receita em centavos, somada dos pagamentos das indicadas. */
export interface PartnerStats {
  signups: number;
  withVehicle: number;
  withRental: number;
  paying: number;
  revenueCents: number;
}

export interface AdminPartner {
  companyId: string;
  companyName: string;
  /** Código do link (`?ref=CODIGO`): 3 a 20 de `A-Z0-9_-` (CHECK do V181). */
  code: string;
  active: boolean;
  planCode: string;
  planName: string;
  vehicleLimit: number | null;
  /** Desde quando é parceiro (instante com fuso, `2026-12-08T14:00:00-03:00`). */
  since: string;
  /** Link absoluto de indicação, como o servidor monta. */
  link: string;
  /**
   * Preenchido quando a empresa ainda paga no cartão: a cobrança para no fim do período pago e o
   * plano parceiro começa nesta data (UTC sem fuso). Nulo = já vale. Enquanto agendada, `planCode`,
   * `planName` e `vehicleLimit` descrevem o plano que ela vai ganhar.
   */
  pendingStartAt: string | null;
  /** Quando foi removido (instante com fuso); nulo enquanto ativo. Removido = `active: false`. */
  removedAt: string | null;
  /** Status cru da assinatura viva (`PARTNER`, `ACTIVE` enquanto agendada…); nulo sem assinatura. */
  subscriptionStatus: string | null;
  stats: PartnerStats;
}

/** Status da assinatura de uma locadora indicada. */
export type ReferredStatus = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELED' | 'PARTNER';

export interface ReferredCompany {
  companyId: string;
  name: string;
  signedUpAt: string;
  /** Aberto de propósito: status novo do servidor vira um chip neutro, não some. Nulo = sem assinatura. */
  status: ReferredStatus | (string & {}) | null;
  paidCents: number;
}

export interface AdminPartnerDetail extends AdminPartner {
  referred: ReferredCompany[];
}

export interface CreatePartnerRequest {
  companyId: string;
  planCode: string;
  code: string;
}

export interface ChangePartnerPlanRequest {
  planCode: string;
}
