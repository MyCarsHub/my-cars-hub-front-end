import { PlanResponse } from '../../../types/billing.types';
import { planTierOf } from '../../../utils/plan-features';
import { ALL_PLANS_TIERS, couponPlanLabel, discountLabel } from './coupon-copy';
import { CouponPeriodChoice } from './coupon-plan-field';

export interface CheapestPlan {
  cents: number;
  plan: string;
  price: string;
}

const priceLabel = (cents: number): string => discountLabel({ amountOffCents: cents, percentOff: null });
const planCents = (plan: PlanResponse): number => Math.round(plan.price * 100);

/** "Pro mensal · R$ 149,90": a opção de um plano só. */
export function planOption(plan: PlanResponse): { code: string; label: string } {
  return { code: plan.code, label: `${couponPlanLabel(plan.code)} · ${priceLabel(planCents(plan))}` };
}

/**
 * O plano mais barato que "todos os planos" cobre: um desconto em R$ do tamanho dele
 * deixaria esse plano de graça. O servidor confere de novo com a tabela de planos.
 */
export function cheapestPlan(onSale: readonly PlanResponse[], period: CouponPeriodChoice): CheapestPlan | null {
  const covered = onSale.filter(
    (plan) =>
      (ALL_PLANS_TIERS as readonly string[]).includes(planTierOf(plan.name) ?? '') &&
      (period === 'BOTH' || plan.period === period),
  );
  const plan = covered.reduce<PlanResponse | null>((min, p) => (!min || p.price < min.price ? p : min), null);
  if (!plan) return null;
  const cents = planCents(plan);
  return { cents, plan: couponPlanLabel(plan.code), price: priceLabel(cents) };
}

/** Valor em R$ que zera (ou passa) o plano mais barato. */
export function overLimitText(cents: number, cheapest: CheapestPlan): string | null {
  if (cents < cheapest.cents) return null;
  const relation = cents === cheapest.cents ? 'é o preço do' : 'é mais que o';
  return `${priceLabel(cents)} ${relation} ${cheapest.plan} (${cheapest.price}), o plano mais barato. Use um valor menor ou escolha um plano só.`;
}

/** Inteiro dentro da faixa, ou `null`: `1e2` e `3,5` não passam. */
export function wholeNumber(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw);
  return value >= min && value <= max ? value : null;
}
