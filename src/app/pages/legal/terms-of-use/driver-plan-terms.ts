import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { formatBrl } from '../../../pipes/brl.pipe';
import { DRIVER_PLAN, FINE_LOOKUP_PRICE_CENTS } from '../../landing/landing-plans';
import { LegalLang } from '../legal-lang';

/**
 * Termos, seção 4: as regras do plano do motorista com carro próprio (FEAT-0858).
 *
 * Cada frase descreve o que o servidor faz hoje. Preços e dias vêm de `landing-plans.ts`, a mesma
 * cópia que a página pública usa, para os dois textos nunca discordarem.
 */
@Component({
  selector: 'app-driver-plan-terms',
  templateUrl: './driver-plan-terms.html',
  styleUrl: '../legal-part.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverPlanTerms {
  readonly lang = input.required<LegalLang>();

  protected readonly price = formatBrl(DRIVER_PLAN.monthlyCents);
  protected readonly trialDays = DRIVER_PLAN.trialDays;
  protected readonly freeMonths = DRIVER_PLAN.freeHistoryMonths;
  protected readonly lookupPrice = formatBrl(FINE_LOOKUP_PRICE_CENTS);
}
