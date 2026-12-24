import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { BrlPipe } from '../../../pipes/brl.pipe';
import type { Expense } from '../../../types/expense.types';
import { formatPlate } from '../../../utils/display-format';
import { monthName, monthOf } from '../../../utils/expenses-view';
import { fullDate } from '../../../utils/owners-view';

/** Detalhe do gasto no visual novo: o valor, o que ele muda no painel, o gasto e o carro. */
@Component({
  selector: 'app-expense-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlPipe, Icon, KvList, ListChevron, ListGroup, ListRow, PaintedCard, RouterLink],
  host: { class: 'block' },
  template: `
    @let e = expense();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        <app-painted-card tone="orange" data-expense-value-card>
          <span class="text-sm">Valor do gasto</span>
          <span class="text-4xl font-medium tabular-nums wrap-anywhere" data-expense-amount>{{ e.amountCents | brl }}</span>
          <span class="text-base">Conta em {{ month() }}, pela data do gasto ({{ date() }}).</span>
        </app-painted-card>

        <app-list-group heading="O que muda no painel" headInside flushTop data-card="effect">
          <!-- O rótulo fica inteiro; o valor que não cabe ao lado desce para a linha de baixo. -->
          <dl appKvList dense class="[&>div]:flex-wrap [&>div]:gap-y-0.5! [&_dt]:flex-none! [&_dd]:ml-auto!">
            <div><dt>Despesas de {{ month() }}</dt><dd class="tabular-nums whitespace-nowrap">+ {{ e.amountCents | brl }}</dd></div>
            <div><dt>Lucro de {{ month() }}</dt><dd class="tabular-nums whitespace-nowrap">− {{ e.amountCents | brl }}</dd></div>
            <div><dt>Calendário financeiro</dt><dd>Saída em {{ date() }}</dd></div>
            <div><dt>Entra em</dt><dd>{{ e.vehicleId ? 'Rentabilidade do carro' : 'Só no total da locadora' }}</dd></div>
          </dl>
        </app-list-group>
      </div>

      <div class="min-w-0 space-y-stack">
        <app-list-group heading="Gasto" headInside flushTop data-card="expense">
          <dl appKvList dense class="[&_dt]:flex-none!">
            <div><dt>Categoria</dt><dd>{{ e.categoryLabel }}</dd></div>
            <div><dt>Data</dt><dd class="tabular-nums">{{ date() }}</dd></div>
            <div><dt>Descrição</dt><dd class="wrap-anywhere">{{ e.description }}</dd></div>
            @if (!e.vehicleId) {
              <div><dt>Veículo</dt><dd>Locadora toda</dd></div>
            }
          </dl>
        </app-list-group>

        @if (e.vehicleId; as id) {
          <app-list-group data-card="vehicle">
            <a appListRow data-link="vehicle" [routerLink]="['/veiculos', id]">
              <span class="tile"><app-icon name="car" [size]="20" /></span>
              <span class="t">
                <b class="tabular-nums">{{ car().plate || 'Veículo' }}</b>
                <small>{{ car().model || 'Ver o veículo' }}</small>
              </span>
              <app-list-chevron />
            </a>
          </app-list-group>
        }
      </div>
    </div>
  `,
})
export class ExpenseDetailBoard {
  readonly expense = input.required<Expense>();

  protected readonly month = computed(() => monthName(monthOf(this.expense().expenseDate)));
  protected readonly date = computed(() => fullDate(this.expense().expenseDate));
  /** O servidor manda "placa · modelo" num texto só. */
  protected readonly car = computed(() => {
    const [plate = '', ...model] = (this.expense().vehicleLabel ?? '').split(' · ');
    return { plate: formatPlate(plate), model: model.join(' ') };
  });
}
