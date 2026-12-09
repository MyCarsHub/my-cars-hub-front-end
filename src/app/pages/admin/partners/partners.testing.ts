import type { AdminPartner, AdminPartnerDetail } from '../../../types/admin-partner.types';
import type { PlanResponse } from '../../../types/billing.types';

/** Dados dos specs de Parceiros: os do canvas "Parceiros (08/12)". */
export const FKM: AdminPartner = {
  companyId: 'co-fkm',
  companyName: 'FKM Veiculos',
  code: 'FKM',
  active: true,
  planCode: 'STARTER_MONTHLY_STRIPE',
  planName: 'Starter',
  vehicleLimit: 15,
  since: '2026-11-10T14:00:00-03:00',
  link: 'https://www.mycarshub.app.br/?ref=FKM',
  pendingStartAt: null,
  removedAt: null,
  subscriptionStatus: 'PARTNER',
  stats: { signups: 6, withVehicle: 4, withRental: 3, paying: 2, revenueCents: 16086 },
};

export const MAIS: AdminPartner = {
  companyId: 'co-mais',
  companyName: 'Mais Midia',
  code: 'MAISMIDIA',
  active: true,
  planCode: 'PRO_MONTHLY_STRIPE',
  planName: 'Pro',
  vehicleLimit: 25,
  since: '2026-11-20T09:00:00-03:00',
  link: 'https://www.mycarshub.app.br/?ref=MAISMIDIA',
  pendingStartAt: '2026-12-18T15:00:00',
  removedAt: null,
  subscriptionStatus: 'ACTIVE',
  stats: { signups: 3, withVehicle: 2, withRental: 1, paying: 1, revenueCents: 10493 },
};

/** Removido em 08/12 (ainda na lista, com 7 dias para assinar). */
export const REMOVED: AdminPartner = {
  ...FKM,
  companyId: 'co-old',
  companyName: 'Velha Parceira',
  code: 'VELHA',
  active: false,
  removedAt: '2026-12-08T10:00:00-03:00',
  link: 'https://www.mycarshub.app.br/?ref=VELHA',
};

export const FKM_DETAIL: AdminPartnerDetail = {
  ...FKM,
  referred: [
    { companyId: 'r1', name: 'Locadora Rota Sul', signedUpAt: '2026-11-14T12:00:00', status: 'ACTIVE', paidCents: 10493 },
    { companyId: 'r2', name: 'Auto Leste Locações', signedUpAt: '2026-12-01', status: 'TRIALING', paidCents: 0 },
    { companyId: 'r3', name: 'Vip Rent', signedUpAt: '2026-11-21T12:00:00', status: 'EXPIRED', paidCents: 0 },
    { companyId: 'r4', name: 'Moove Car', signedUpAt: '2026-12-02T12:00:00', status: null, paidCents: 0 },
  ],
};

const plan = (code: string, name: string, vehicleLimit: number): PlanResponse => ({
  id: code,
  code,
  name,
  period: 'MONTHLY',
  price: 99,
  vehicleLimit,
  trialDays: 0,
  productExternalId: null,
  gateway: 'stripe',
});

export const PARTNER_PLANS: PlanResponse[] = [
  plan('STARTER_MONTHLY_STRIPE', 'STARTER', 15),
  plan('PRO_MONTHLY_STRIPE', 'PRO', 25),
  plan('SCALE_MONTHLY_STRIPE', 'SCALE', 90),
];
