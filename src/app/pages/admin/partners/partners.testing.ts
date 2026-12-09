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
  since: '2026-11-10',
  link: 'https://www.mycarshub.app.br/?ref=FKM',
  pendingStartAt: null,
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
  since: '2026-11-20',
  link: 'https://www.mycarshub.app.br/?ref=MAISMIDIA',
  pendingStartAt: '2026-12-18',
  stats: { signups: 3, withVehicle: 2, withRental: 1, paying: 1, revenueCents: 10493 },
};

export const FKM_DETAIL: AdminPartnerDetail = {
  ...FKM,
  referred: [
    { companyId: 'r1', name: 'Locadora Rota Sul', signedUpAt: '2026-11-14', status: 'ACTIVE', paidCents: 10493 },
    { companyId: 'r2', name: 'Auto Leste Locações', signedUpAt: '2026-12-01', status: 'TRIALING', paidCents: 0 },
    { companyId: 'r3', name: 'Vip Rent', signedUpAt: '2026-11-21', status: 'EXPIRED', paidCents: 0 },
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
