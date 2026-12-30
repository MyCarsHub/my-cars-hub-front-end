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

/** A bandeira na plaquinha do cartão: "VISA", "MC". */
export function brandShort(brand: string | null | undefined): string {
  switch ((brand ?? '').toLowerCase()) {
    case 'mastercard':
      return 'MC';
    case 'amex':
      return 'AMEX';
    case '':
      return '••';
    default:
      return (brand ?? '').slice(0, 4).toUpperCase();
  }
}

/** "79,90", "299", "1.599", sem o "R$" (a grade o desenha menor); com `forceCents`, "R$ 299,00". */
export function formatPlanPrice(value: number, forceCents = false): string {
  const text = formatCents(Math.round(value * 100));
  return forceCents ? text : text.replace(/^R\$\s*/, '').replace(/,00$/, '');
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 79,90" a partir de centavos. */
export function formatCents(cents: number): string {
  return BRL.format(cents / 100).replace(/\u00A0/g, ' ');
}

/** O número grande: "1.234" e "56", repartidos do mesmo texto. */
export function splitCents(value: number): { reais: string; cents: string } {
  const [reais, cents] = formatCents(value)
    .replace(/^R\$\s*/, '')
    .split(',');
  return { reais, cents };
}
