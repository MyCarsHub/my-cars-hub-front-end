import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ChargeLineKind } from '../../../types/billing.types';
import { ChargeRow, ChargeTotal } from '../billing-charges';

type Icon = 'bonus' | 'discount' | 'search' | 'doc';

function iconOf(kind: ChargeLineKind, link: string | null): Icon {
  if (kind === 'VEHICLE_BONUS') return 'bonus';
  if (kind === 'DISCOUNT') return 'discount';
  return link ? 'search' : 'doc';
}

/**
 * As linhas de "O que você paga" (FEAT-0598): plano, bônus, extras de multas, consultas avulsas e
 * desconto. Uma marcação só para a Assinatura e para o cartão do painel (FEAT-0654), para as duas
 * telas dizerem a mesma coisa do mesmo jeito.
 */
@Component({
  selector: 'app-charge-line-rows',
  imports: [NgTemplateOutlet, RouterLink, ListRow, ListChevron],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col min-w-0' },
  template: `
    @for (r of items(); track $index) {
      @if (r.link) {
        <a
          appListRow
          class="row"
          [routerLink]="r.link"
          [attr.data-kind]="r.kind"
          data-testid="wyp-line"
        >
          <ng-container *ngTemplateOutlet="body; context: { $implicit: r }" />
          <app-list-chevron />
        </a>
      } @else {
        <div appListRow class="row" [attr.data-kind]="r.kind" data-testid="wyp-line">
          <ng-container *ngTemplateOutlet="body; context: { $implicit: r }" />
        </div>
      }
    }

    <ng-template #body let-r>
      <span class="tile" aria-hidden="true">
        @switch (r.icon) {
          @case ('bonus') {
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="3" y="8" width="18" height="4" rx="1" />
              <path
                d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"
              />
            </svg>
          }
          @case ('discount') {
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
              <path d="M7.5 7.5h.01" />
            </svg>
          }
          @case ('search') {
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          }
          @default {
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6M8 13h8M8 17h5" />
            </svg>
          }
        }
      </span>
      <span class="t"
        ><b>{{ r.title }}</b>
        @if (r.sub) {
          <small>{{ r.sub }}</small>
        }
      </span>
      <span
        class="v font-semibold tabular-nums whitespace-nowrap"
        [class]="r.tone ? 'text-success-900! dark:text-success-100!' : 'text-fg!'"
        >{{ r.amount }}</span
      >
    </ng-template>
  `,
})
export class ChargeLineRows {
  readonly rows = input<readonly ChargeRow[]>([]);

  protected readonly items = computed(() =>
    this.rows().map((r) => ({ ...r, icon: iconOf(r.kind, r.link) })),
  );
}

/** "Próxima cobrança · <data>  <total do servidor>": a linha de total de "O que você paga". */
@Component({
  selector: 'app-charge-total',
  imports: [KvList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <dl appKvList class="charge-total">
      <div>
        <dt class="text-fg! font-semibold text-[15.5px]" data-testid="wyp-total-label">
          {{ total().label }}
        </dt>
        @if (total().amount) {
          <dd
            class="text-[17px] tabular-nums"
            [class.text-fg-muted!]="total().pending"
            data-testid="wyp-total"
          >
            {{ total().amount }}
          </dd>
        }
      </div>
    </dl>
  `,
  styles: `
    .charge-total {
      padding-top: 0;
    }
    .charge-total > div {
      padding-top: 14px;
      padding-bottom: 14px;
    }
  `,
})
export class ChargeTotalLine {
  readonly total = input.required<ChargeTotal>();
}
