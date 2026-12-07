import { Router } from '@angular/router';
import { PLAN_PRICES } from './landing-plans';
import { PlanTier } from '../../utils/plan-limits';
import { PLAN_TIER_ORDER } from '../../utils/plan-features';
import { PLAN_COPY, planRows } from '../../utils/plan-grid-copy';
import { PlanIntentService } from '../../services/plan-intent.service';
import type { PlanColumn } from '../billing/plan-grid';
import { environment } from '../../../environments/environment';
import { SIGNUP_QUERY } from '../google-login/login-mode';

/**
 * As colunas de planos que a landing anuncia, nas duas versões do teste A/B.
 *
 * A versão A desenha com a grade da Assinatura (`app-plan-grid`), a B com cartões próprios;
 * os números e textos saem daqui para as duas nunca anunciarem coisas diferentes. Preços vêm
 * de `landing-plans.ts`, texto de `utils/plan-grid-copy.ts` (o mesmo do app).
 */
export function landingPlanColumns(yearly: boolean): PlanColumn[] {
  const paid = (monthly: number, yearlyTotal: number) => ({
    price: gridPrice(yearly ? yearlyTotal : monthly),
    per: yearly ? '/ano' : '/mês',
    sub: yearly ? `R$ ${gridPrice(yearlyTotal / 12, true)} por mês` : 'Cobrado todo mês',
  });
  const byTier: Readonly<
    Record<PlanTier, { price: string; per: string | null; sub: string; cta: string }>
  > = {
    TRIAL: {
      price: 'Grátis',
      per: null,
      sub: `${PLAN_PRICES.trialDays} dias, sem cartão`,
      cta: 'Começar 14 dias grátis',
    },
    STARTER: {
      ...paid(PLAN_PRICES.starterMonthly, PLAN_PRICES.starterYearlyTotal),
      cta: 'Assinar Starter',
    },
    PRO: { ...paid(PLAN_PRICES.proMonthly, PLAN_PRICES.proYearlyTotal), cta: 'Assinar Pro' },
    SCALE: {
      ...paid(PLAN_PRICES.scaleMonthly, PLAN_PRICES.scaleYearlyTotal),
      cta: 'Assinar Scale',
    },
    // V127: "Sob consulta" — vendido por contato (`plans.contact_only`).
    ENTERPRISE: {
      price: 'Sob consulta',
      per: null,
      sub: 'Preço conforme a frota',
      cta: 'Falar com a gente',
    },
  };
  return PLAN_TIER_ORDER.map((tier) => {
    const t = byTier[tier];
    return {
      tier,
      name: PLAN_COPY[tier].name,
      pitch: PLAN_COPY[tier].pitch,
      price: t.price,
      per: t.per,
      sub: t.sub,
      rows: planRows(tier),
      current: false,
      recommended: false,
      featured: tier === 'PRO',
      ctaLabel: t.cta,
      ctaDisabled: false,
      ctaAria: `${t.cta} — plano ${PLAN_COPY[tier].name}`,
      note: null,
      error: null,
      plan: null,
      contact: tier === 'ENTERPRISE',
    };
  });
}

/** Desconto do anual, medido no Pro (o mesmo em todos: anual = 10x o mensal). */
export function landingProSavings(): number {
  return Math.round((1 - PLAN_PRICES.proYearlyTotal / (PLAN_PRICES.proMonthly * 12)) * 100);
}

/**
 * Guarda a INTENÇÃO (não uma assinatura) e manda ao login; o onboarding a mostra depois.
 * Enterprise é contato pelo WhatsApp do suporte, nunca intenção de compra; sem número
 * configurado, cai no login como teste.
 */
export function chooseLandingPlan(
  tier: PlanTier,
  router: Router,
  planIntent: PlanIntentService,
): void {
  if (tier === 'ENTERPRISE') {
    const phone = environment.supportWhatsapp;
    if (phone && typeof window !== 'undefined') {
      const text = encodeURIComponent('Olá! Quero falar sobre o plano Enterprise do MyCarsHub.');
      window.open(`https://wa.me/${phone}?text=${text}`, '_blank', 'noopener');
      return;
    }
    planIntent.remember('TRIAL');
    router.navigate(['/login'], { queryParams: SIGNUP_QUERY });
    return;
  }
  planIntent.remember(tier);
  // Todo botão de plano é cadastro: o login abre no modo "Comece seus 14 dias grátis".
  router.navigate(['/login'], { queryParams: SIGNUP_QUERY });
}

/** "79,90", "299", "1.599" — o "R$" a tela desenha menor. */
function gridPrice(value: number, forceCents = false): string {
  const whole = Math.abs(value - Math.round(value)) < 0.005 && !forceCents;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(value);
}
