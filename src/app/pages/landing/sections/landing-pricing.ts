import { ChangeDetectionStrategy, Component } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { formatBrl } from '../../../pipes/brl.pipe';
import { PLAN_CAPACITY } from '../../../utils/plan-limits';
import { formatPtBrMoney } from '../../../utils/ptbr-number';
import { TRIAL_LIMIT } from '../content/shared';
import { FIRST_SUBSCRIPTION_COUPON, PLAN_PRICES } from '../landing-plans';

const SALES_MESSAGE = 'Olá! Quero falar sobre o plano Enterprise do MyCarsHub.';

function plan(name: string, vehicles: number, monthly: number) {
  const cents = Math.round(monthly * 100);
  const [whole, decimals] = formatPtBrMoney(cents).split(',');
  const discounted = Math.round((cents * (100 - FIRST_SUBSCRIPTION_COUPON.percentOff)) / 100);
  return { name, vehicles, whole, decimals: `,${decimals}`, first: formatBrl(discounted) };
}

/** Planos e cupom. Todo número sai de `PLAN_PRICES`, `PLAN_CAPACITY` e do cupom. */
@Component({
  selector: 'app-landing-pricing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing-pricing.html',
  styleUrls: ['./heading.css', './landing-pricing.css'],
})
export class LandingPricing {
  protected readonly coupon = FIRST_SUBSCRIPTION_COUPON;
  protected readonly plans = [
    plan('Starter', PLAN_CAPACITY.STARTER.vehicles, PLAN_PRICES.starterMonthly),
    plan('Pro', PLAN_CAPACITY.PRO.vehicles, PLAN_PRICES.proMonthly),
    plan('Scale', PLAN_CAPACITY.SCALE.vehicles, PLAN_PRICES.scaleMonthly),
  ];
  protected readonly enterpriseFrom = PLAN_CAPACITY.SCALE.vehicles;
  protected readonly trialDays = PLAN_PRICES.trialDays;
  protected readonly trialLimit = TRIAL_LIMIT;
  protected readonly salesUrl = `https://wa.me/${environment.supportWhatsapp}?text=${encodeURIComponent(SALES_MESSAGE)}`;
}
