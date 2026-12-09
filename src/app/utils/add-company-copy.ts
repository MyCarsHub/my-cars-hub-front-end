import { PLAN_CAPACITY, PlanTier } from './plan-limits';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 134,91" with a plain space (the formatter's NBSP breaks text comparisons and copy). */
export function formatBrl(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return BRL.format(value).replace(/\u00a0/g, ' ');
}

/**
 * "Até 25 carros" for a plan code of the pricing endpoint ("PRO", "PRO_MONTHLY_STRIPE", …).
 * The tier is the code's first word; the cap comes from `PLAN_CAPACITY`, never typed here.
 * Unknown tier: empty, and the row simply has no second line.
 */
export function planCapLabel(planCode: string | null | undefined): string {
  const tier = (planCode ?? '').toUpperCase().split(/[_\s-]/, 1)[0] as PlanTier;
  const cap = PLAN_CAPACITY[tier];
  return cap ? `Até ${cap.vehicles} carros` : '';
}

/** "Pro" for "PRO_MONTHLY_STRIPE"; the pricing row's `name` wins wherever it exists. */
export function planDisplayName(planCode: string | null | undefined): string {
  const tier = (planCode ?? '').split(/[_\s-]/, 1)[0];
  return tier ? tier.charAt(0).toUpperCase() + tier.slice(1).toLowerCase() : '';
}

/** "(10% de desconto enquanto você administrar)" — the canvas line under every price. */
export function discountWhile(percent: number, who: string): string {
  return `(${percent}% de desconto enquanto ${who} administrar)`;
}

/** "08/12" for a local ISO date-time ("2026-12-08T13:00:00"); empty for anything else. */
export function shortDate(iso: string | null | undefined): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(iso ?? '');
  return match ? `${match[2]}/${match[1]}` : '';
}
