import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, output } from '@angular/core';

import type { InsuranceInstallment } from '../../types/insurance.types';

const BASE = 'rounded-lg text-xs px-3 transition-colors disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2';
const UNDO = 'font-medium border border-edge-strong text-fg-soft hover:bg-surface-muted focus-visible:ring-primary-600';
const PAY = 'font-semibold bg-emerald-700 hover:bg-emerald-800 text-white focus-visible:ring-emerald-700 focus-visible:ring-offset-2';
const WIDE = 'w-full inline-flex items-center justify-center min-h-[44px]';

/** O botão de uma parcela no visual antigo: marcar como paga, ou desfazer o pagamento. */
@Component({
  selector: 'app-insurance-installment-action',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [disabled]="busy()" [attr.aria-label]="label()" [class]="look()" (click)="pressed.emit(row())">
      {{ row().paid ? (wide() ? 'Desfazer pagamento' : 'Desfazer') : 'Marcar como paga' }}
    </button>
  `,
})
export class InsuranceInstallmentAction {
  readonly row = input.required<InsuranceInstallment>();
  readonly busy = input(false);
  /** No celular o botão ocupa a linha inteira do cartão. */
  readonly wide = input(false, { transform: booleanAttribute });
  readonly pressed = output<InsuranceInstallment>();

  protected readonly label = computed(() =>
    this.row().paid
      ? `Desfazer pagamento da parcela ${this.row().number}`
      : `Marcar parcela ${this.row().number} como paga`,
  );
  protected readonly look = computed(
    () => `${BASE} ${this.row().paid ? UNDO : PAY} ${this.wide() ? WIDE : 'py-1.5'}`,
  );
}
