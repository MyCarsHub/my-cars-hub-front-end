import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { Button } from '../../../../components/core/button/button';
import { formatBRL } from '../../../../types/dashboard.types';
import {
  OverdueFeeSummary,
  formatLocalDateTime,
  graceHoursLabel,
  overdueFeeFormula,
  overdueRuleLabel,
} from '../../../../types/overdue.types';

/**
 * New look of the end-rental sheet: what the late-fee preview answered, in the shared banner. Three
 * answers and never a fourth: it failed (which is not "no fee"), there is a fee, or it is on time.
 * The consent stays in the dialog, which owns the lock of its button.
 */
@Component({
  selector: 'app-end-rental-late-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, Button],
  host: { class: 'block' },
  template: `
    @if (error() !== null) {
      <app-alert-banner variant="error" data-testid="late-fee-unknown">
        <p class="text-base font-semibold">Não foi possível calcular a multa por atraso</p>
        <p class="mt-1">{{ error() }}</p>
        <p class="mt-1">
          Isso <b>não</b> significa que não há multa: a falha é na consulta, não na regra. Se houver
          atraso, a cobrança será lançada na conclusão do mesmo jeito.
        </p>
        <button
          type="button"
          appButton="black"
          small
          class="mt-3"
          [disabled]="busy()"
          (click)="retry.emit()"
        >
          Tentar de novo
        </button>
      </app-alert-banner>
    } @else if (preview(); as fee) {
      @if (late()) {
        <app-alert-banner variant="warning" data-testid="late-fee">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p class="text-base font-semibold">
              {{ fee.chargeId ? 'Multa por atraso já lançada' : 'Devolução em atraso' }}
            </p>
            <p class="text-lg font-semibold tabular-nums">{{ total() }}</p>
          </div>
          <p class="mt-1 tabular-nums" data-testid="late-fee-formula">{{ formula() }}</p>
          <dl class="mt-2 space-y-0.5 font-normal">
            @for (fact of facts(); track fact.label) {
              <div class="flex flex-wrap gap-x-1">
                <dt class="font-medium">{{ fact.label }}:</dt>
                <dd class="tabular-nums">{{ fact.value }}</dd>
              </div>
            }
          </dl>
          <p class="mt-2 font-normal" data-testid="overdue-count-rule">
            Uma diária a cada 24 horas depois do prazo; o período começado conta inteiro.
          </p>
          @if (fee.chargeId) {
            <p class="mt-1 font-normal">
              Esta cobrança já existe no aluguel: concluir não gera outra.
            </p>
          }
        </app-alert-banner>
      } @else {
        <app-alert-banner variant="success" data-testid="late-fee-none">
          Devolução dentro do prazo, nenhuma multa será cobrada. O prazo com {{ grace() }} de
          tolerância vai até <b class="tabular-nums">{{ dueAt() }}</b>.
        </app-alert-banner>
      }
    }
  `,
})
export class EndRentalLateNotice {
  readonly preview = input<OverdueFeeSummary | null>(null);
  readonly error = input<string | null>(null);
  /** There is a fee to show; the dialog decides it, because its lock depends on the same answer. */
  readonly late = input(false);
  readonly busy = input(false);

  readonly retry = output<void>();

  protected readonly total = computed(() => formatBRL(this.preview()?.amount ?? 0));
  protected readonly formula = computed(() => {
    const fee = this.preview();
    return fee ? overdueFeeFormula(fee) : '';
  });
  protected readonly grace = computed(() => graceHoursLabel(this.preview()?.graceHours ?? 0));
  protected readonly dueAt = computed(() => formatLocalDateTime(this.preview()?.dueAt));
  protected readonly facts = computed(() => {
    const fee = this.preview();
    if (!fee) return [];
    return [
      { label: `Prazo (fim do aluguel + ${this.grace()})`, value: this.dueAt() },
      { label: 'Devolução informada', value: formatLocalDateTime(fee.returnedAt) },
      { label: 'Regra da empresa', value: overdueRuleLabel(fee.multiplierBps, fee.graceHours) },
    ];
  });
}
