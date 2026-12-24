import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FieldBox } from '../../../components/form-field/field-box';
import { SegmentedTabs, SegmentedTabsOption } from '../../../components/core/segmented-tabs/segmented-tabs';
import { ALL_PLANS_CODE, CouponPlansPeriod } from '../../../types/admin-coupon.types';
import { allPlansNames } from './coupon-copy';

/** `BOTH` é só da tela: no pedido, valer nos dois é não mandar `plansPeriod`. */
export type CouponPeriodChoice = CouponPlansPeriod | 'BOTH';

const PERIOD_OPTIONS: readonly SegmentedTabsOption<CouponPeriodChoice>[] = [
  { value: 'BOTH', label: 'Mensais e anuais', testId: 'coupon-period-both' },
  { value: 'MONTHLY', label: 'Só mensais', testId: 'coupon-period-monthly' },
  { value: 'YEARLY', label: 'Só anuais', testId: 'coupon-period-yearly' },
];

const PERIOD_HINT: Record<CouponPeriodChoice, string> = {
  BOTH: 'Vale no mensal e no anual.',
  MONTHLY: 'Vale só nos planos mensais. Quem assina o anual paga o preço cheio.',
  YEARLY: 'Vale só nos planos anuais. Quem assina o mensal paga o preço cheio.',
};

/** Em que plano o cupom vale e, em todos os planos, em quais períodos. */
@Component({
  selector: 'app-coupon-plan-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AlertBanner, FieldBox, SegmentedTabs],
  host: { class: 'flex flex-col gap-2' },
  template: `
    <label class="flex flex-col gap-1">
      <span class="text-sm font-medium text-fg-muted">Plano</span>
      <app-field-box select>
        <select
          [formControl]="control()"
          data-testid="coupon-plan"
          class="min-h-12 w-full rounded-xl border border-edge-field bg-surface px-3 text-base text-fg
                 focus:outline-none focus:ring-2 focus:ring-primary-400"
        >
          <option value="" disabled>Escolha o plano</option>
          <option [value]="allPlansCode" data-testid="coupon-plan-all">{{ allPlansLabel }}</option>
          @for (option of options(); track option.code) {
            <option [value]="option.code">{{ option.label }}</option>
          }
        </select>
      </app-field-box>
    </label>
    @if (allPlans()) {
      <app-segmented-tabs
        ariaLabel="Em quais planos o cupom vale"
        [options]="periodOptions"
        [value]="period()"
        (selected)="periodChange.emit($event)"
      />
      @if (periodError(); as message) {
        <p class="text-sm text-rose-700 dark:text-rose-300" role="alert" data-testid="coupon-period-error">
          {{ message }}
        </p>
      }
      <p class="text-xs text-fg-subtle" data-testid="coupon-plan-all-hint">
        {{ hint() }} O Enterprise fica de fora: ele é sob consulta.
      </p>
    }
    @if (error(); as err) {
      <app-alert-banner variant="error" [message]="err" />
    }
  `,
})
export class CouponPlanField {
  readonly control = input.required<FormControl<string>>();
  readonly options = input.required<readonly { code: string; label: string }[]>();
  readonly allPlans = input(false);
  readonly period = input<CouponPeriodChoice>('BOTH');
  /** A recusa do servidor ao período escolhido. */
  readonly periodError = input<string | null>(null);
  /** Os planos não carregaram. */
  readonly error = input<string | null>(null);
  readonly periodChange = output<CouponPeriodChoice>();

  protected readonly allPlansCode = ALL_PLANS_CODE;
  protected readonly allPlansLabel = `Todos os planos (${allPlansNames()})`;
  protected readonly periodOptions = PERIOD_OPTIONS;
  protected readonly hint = computed(() => PERIOD_HINT[this.period()]);
}
