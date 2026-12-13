import { planTierOf } from '../../utils/plan-features';
import { PLAN_COPY } from '../../utils/plan-grid-copy';

/** Formatação comum da página Assinatura e dos componentes filhos dela. */

/** "Starter", "Pro"… a partir do `plans.name` da API. */
export function displayPlanName(name: string | null): string {
  const tier = planTierOf(name);
  if (tier) return PLAN_COPY[tier].name;
  if (!name) return '';
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

export function brandName(brand: string | null | undefined): string {
  switch ((brand ?? '').toLowerCase()) {
    case 'visa':
      return 'Visa';
    case 'mastercard':
      return 'Mastercard';
    case 'amex':
      return 'Amex';
    case 'elo':
      return 'Elo';
    case 'hipercard':
      return 'Hipercard';
    case '':
      return 'Cartão';
    default:
      return brand!.charAt(0).toUpperCase() + brand!.slice(1);
  }
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 79,90" a partir de centavos. */
export function formatCents(cents: number): string {
  return BRL.format(cents / 100).replace(/\u00A0/g, ' ');
}
