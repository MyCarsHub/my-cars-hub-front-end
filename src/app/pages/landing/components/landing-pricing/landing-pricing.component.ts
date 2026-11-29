import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { PLAN_PRICES } from '../../landing-plans';
import { chooseLandingPlan, landingPlanColumns, landingProSavings } from '../../landing-plan-columns';
import { PlanTier } from '../../../../utils/plan-limits';
import { PlanIntentService } from '../../../../services/plan-intent.service';
import { PlanColumn, PlanGrid } from '../../../billing/plan-grid';

type BillingCycle = 'monthly' | 'yearly';

/**
 * Seção de planos da landing (rev. 2026-10-29, aprovada pelo dono).
 *
 * É a MESMA grade da Assinatura (`app-plan-grid`): cinco colunas iguais e
 * alinhadas, a mesma superfície para todos os planos e só o Pro em destaque
 * (borda acesa, "Mais escolhido", CTA cheio). O texto das colunas sai de
 * `utils/plan-grid-copy.ts`, o mesmo que o app usa — a landing nunca promete
 * algo diferente do que a tela de planos mostra.
 *
 * Os preços são escritos à mão em `landing-plans.ts`: a landing pública não tem
 * sessão e o catálogo do billing exige autenticação. `landing-plans.spec.ts`
 * guarda o espelho com o banco.
 */
@Component({
  selector: 'app-landing-pricing',
  imports: [PlanGrid],
  templateUrl: './landing-pricing.component.html',
  styleUrls: ['./landing-pricing.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingPricingComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  private readonly planIntent = inject(PlanIntentService);

  protected readonly cycle = signal<BillingCycle>('monthly');

  constructor() {
    this.revealOnScroll();
  }

  /** Desconto do anual, medido no Pro (o mesmo em todos: anual = 10x o mensal). */
  protected readonly proSavings = computed(() => landingProSavings());

  protected readonly gridCycle = computed(
    () => (this.cycle() === 'monthly' ? 'MONTHLY' : 'YEARLY') as 'MONTHLY' | 'YEARLY',
  );

  /** Cinco colunas, mesma superfície; só o Pro em destaque. */
  protected readonly columns = computed<PlanColumn[]>(() =>
    landingPlanColumns(this.cycle() === 'yearly'),
  );

  /** Só o que é verdade: trial de 14 dias sem cartão; cancelamento a qualquer momento (FAQ). */
  protected readonly trustItems: readonly string[] = [
    `${PLAN_PRICES.trialDays} dias grátis`,
    'Sem cartão no teste',
    'Cancele quando quiser',
  ];

  protected setCycle(c: BillingCycle): void {
    this.cycle.set(c);
  }

  /** Intenção de plano e login; Enterprise é contato (ver `chooseLandingPlan`). */
  protected goToLogin(tier: PlanTier): void {
    chooseLandingPlan(tier, this.router, this.planIntent);
  }

  private revealOnScroll(): void {
    // `afterNextRender`: IntersectionObserver não existe no prerender.
    afterNextRender(() => {
      const obs = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              e.target.classList.add('revealed');
              obs.unobserve(e.target);
            }
          }
        },
        { threshold: 0.15 },
      );
      this.host.nativeElement.querySelectorAll('.reveal').forEach((el: Element) => obs.observe(el));
    });
  }
}
