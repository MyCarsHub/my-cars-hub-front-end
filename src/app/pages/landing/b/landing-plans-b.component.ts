import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PLAN_PRICES } from '../landing-plans';
import {
  chooseLandingPlan,
  landingPlanColumns,
  landingProSavings,
} from '../landing-plan-columns';
import { PlanIntentService } from '../../../services/plan-intent.service';
import { BillingCycle } from '../../../types/billing.types';
import { PlanColumn, PlanGrid } from '../../billing/plan-grid';

/**
 * Planos da versão B: a MESMA grade da tela de Assinatura do app (`app-plan-grid`), com os
 * cartões, a chave Mensal/Anual e o verde sólido no anual que o app já mostra (pedido do
 * dono, 29/11: "reproduza o que o app já mostra"). Só o cabeçalho é da landing B.
 * Preços e textos saem de `landingPlanColumns`, os mesmos da versão A.
 */
@Component({
  selector: 'app-landing-plans-b',
  imports: [PlanGrid],
  templateUrl: './landing-plans-b.component.html',
  styleUrl: './landing-plans-b.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingPlansBComponent {
  private readonly router = inject(Router);
  private readonly planIntent = inject(PlanIntentService);

  protected readonly cycle = signal<BillingCycle>('MONTHLY');
  protected readonly savings = landingProSavings();
  protected readonly trialDays = PLAN_PRICES.trialDays;

  protected readonly columns = computed(() => landingPlanColumns(this.cycle() === 'YEARLY'));

  protected setCycle(c: BillingCycle): void {
    this.cycle.set(c);
  }

  protected choose(col: PlanColumn): void {
    chooseLandingPlan(col.tier, this.router, this.planIntent);
  }
}
