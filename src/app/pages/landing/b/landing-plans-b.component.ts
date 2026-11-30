import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PLAN_PRICES } from '../landing-plans';
import { chooseLandingPlan, landingPlanColumns } from '../landing-plan-columns';
import { PlanIntentService } from '../../../services/plan-intent.service';
import { PlanTier } from '../../../utils/plan-limits';

/** Um cartão de plano como a versão B desenha. */
interface PlanCard {
  tier: PlanTier;
  name: string;
  pitch: string;
  price: string;
  /** "por mês", "por ano" ou, sem preço fixo, a frase de baixo ("14 dias, sem cartão"). */
  per: string;
  /** No anual, o equivalente por mês ("R$ 124,92 por mês"), pintado de verde. */
  yearlyMonth: string | null;
  cap: string;
  cta: string;
  ctaAria: string;
}

/**
 * Planos da versão B: o bloco "Do primeiro carro à frota inteira." do canvas "Landing nova
 * (27/11)", aprovado pelo dono em 30/11 ("assim fica bom"): cinco cartões, o Pro pintado de
 * laranja com "Recomendado", e a chave Mensal/Anual que fica verde no anual (pedido do dono).
 * Nomes, frases e preços saem de `landingPlanColumns`, os mesmos da versão A; a capacidade e o
 * suporte prioritário vêm das linhas da grade do app, nunca digitados aqui.
 */
@Component({
  selector: 'app-landing-plans-b',
  templateUrl: './landing-plans-b.component.html',
  styleUrl: './landing-plans-b.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingPlansBComponent {
  private readonly router = inject(Router);
  private readonly planIntent = inject(PlanIntentService);

  protected readonly yearly = signal(false);
  protected readonly trialDays = PLAN_PRICES.trialDays;

  protected readonly cards = computed<PlanCard[]>(() => {
    const yearly = this.yearly();
    return landingPlanColumns(yearly).map((col) => {
      const capacity = col.rows[0]?.label ?? '';
      const priority = col.rows.some((r) => r.label === 'Suporte prioritário');
      const fixedPrice = col.per !== null;
      return {
        tier: col.tier,
        name: col.name,
        pitch: col.pitch,
        price: fixedPrice ? `R$ ${col.price}` : col.price,
        per: fixedPrice ? (col.per === '/ano' ? 'por ano' : 'por mês') : col.sub,
        yearlyMonth: yearly && fixedPrice ? col.sub : null,
        cap: priority ? `${capacity}, suporte prioritário` : capacity,
        cta: col.ctaLabel,
        ctaAria: col.ctaAria,
      };
    });
  });

  protected setYearly(on: boolean): void {
    this.yearly.set(on);
  }

  protected choose(tier: PlanTier): void {
    chooseLandingPlan(tier, this.router, this.planIntent);
  }
}
