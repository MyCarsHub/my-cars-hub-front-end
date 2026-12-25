import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import type { BillingSummary, ChargeLineKind } from '../../../types/billing.types';
import { NEXT_WORDS, chargeRows } from '../billing-charges';

function iconOf(kind: ChargeLineKind): IconName {
  if (kind === 'PLAN') return 'layers';
  if (kind === 'VEHICLE_BONUS') return 'car';
  if (kind === 'DISCOUNT') return 'tag';
  return kind.startsWith('FINES_') ? 'fine' : 'receipt';
}

/**
 * "O que você paga" no visual novo: as mesmas linhas da página de antes (`chargeRows`), com as
 * palavras dos cartões do topo e as linhas de Faturas. Sem o total: ele já é o número do cartão
 * "Próxima cobrança", logo acima.
 */
@Component({
  selector: 'app-billing-charge-list',
  imports: [NgTemplateOutlet, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './billing-rows.css',
  template: `
    <section class="block" aria-labelledby="charges-title" data-testid="what-you-pay">
      <header><h2 id="charges-title">O que você paga</h2></header>
      <ul class="rows">
        @for (row of rows(); track $index) {
          <li>
            @if (row.link) {
              <a
                class="go-row"
                [routerLink]="row.link"
                [attr.data-kind]="row.kind"
                data-testid="wyp-line"
              >
                <ng-container *ngTemplateOutlet="body; context: { $implicit: row }" />
                <app-icon name="chevron-right" />
              </a>
            } @else {
              <div class="go-row" [attr.data-kind]="row.kind" data-testid="wyp-line">
                <ng-container *ngTemplateOutlet="body; context: { $implicit: row }" />
              </div>
            }
          </li>
        }
      </ul>
    </section>

    <ng-template #body let-row>
      <i><app-icon [name]="row.icon" /></i>
      <span>
        <b>{{ row.title }}</b>
        @if (row.sub) {
          <small>{{ row.sub }}</small>
        }
      </span>
      <strong>{{ row.amount }}</strong>
    </ng-template>
  `,
})
export class BillingChargeList {
  readonly summary = input.required<BillingSummary | null>();

  protected readonly rows = computed(() =>
    chargeRows(this.summary(), NEXT_WORDS).map((row) => ({ ...row, icon: iconOf(row.kind) })),
  );
}
