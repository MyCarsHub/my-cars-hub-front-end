import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { IconRow } from '../../../components/core/icon-row/icon-row';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListGroup } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PayoutTrail } from '../../../components/owner-payouts/payout-trail';
import { formatBRL } from '../../../types/dashboard.types';
import type { PayoutDetails } from '../../../types/owner-payout-edit.types';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { statementState } from '../../../utils/owner-payout-now';
import { changeWhen } from '../../../utils/payout-edit-view';
import { documentKind } from '../../../utils/owners-view';
import { statementAccount } from '../../../utils/payout-periods';
import type { ReceiptView } from './statement-summary';

/**
 * Ao lado do extrato no visual novo: a conta resumida, o comprovante, quem mexeu, quem recebe e quem
 * faz o Pix. Coluna no computador, duas a duas no tablet, embaixo dos carros no celular.
 */
@Component({
  selector: 'app-statement-side',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, IconRow, KvList, ListGroup, PageCard, PayoutTrail],
  host: {
    class:
      'grid min-w-0 gap-(--spacing-stack) md:max-lg:grid-cols-2 md:max-lg:items-start lg:gap-5',
  },
  template: `
    @let s = statement();
    <app-list-group heading="Como chegou neste valor" flushTop data-side-account>
      <dl appKvList dense>
        @for (l of account(); track l.key) {
          <div [attr.data-account-line]="l.key">
            <dt>
              {{ l.label }}
              @if (l.key === 'fee' && s.feeType !== 'PERCENT' && s.feeRule) {
                <small class="block text-sm text-pretty" data-fee-rule>{{ s.feeRule }}</small>
              }
            </dt>
            <dd class="shrink-0">{{ l.value }}</dd>
          </div>
        }
        <div data-summary-total>
          <dt class="text-fg!">{{ s.totalCents < 0 ? 'Total do período' : 'A repassar' }}</dt>
          <dd class="shrink-0 font-semibold!">{{ total() }}</dd>
        </div>
      </dl>
      @if (note(); as text) {
        <p class="px-card pb-3 text-sm text-fg-muted text-pretty" data-account-note>{{ text }}</p>
      }
    </app-list-group>

    @if (receipt(); as r) {
      <app-list-group heading="Comprovante do Pix" flushTop data-receipt>
        <a
          [href]="r.url"
          target="_blank"
          rel="noopener"
          class="press mx-1.5 flex items-center rounded-inner px-3 text-fg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <app-icon-row class="min-w-0 flex-1" icon="receipt" [title]="receiptName()" [detail]="receiptDetail()">
            <span class="flex flex-none items-center gap-1.5 text-sm">Abrir <app-icon name="chevron-right" [size]="16" /></span>
          </app-icon-row>
        </a>
      </app-list-group>
    } @else if (receiptLoading()) {
      <div class="h-24 rounded-card bg-placeholder-fill animate-pulse" aria-hidden="true"></div>
    }

    <app-payout-trail class="empty:hidden" [changes]="details()?.changes ?? []" />

    <app-list-group heading="Quem recebe" flushTop data-side-owner>
      <dl appKvList dense>
        <div><dt>Proprietário</dt><dd>{{ s.ownerName }}</dd></div>
        @if (s.documentMasked; as masked) {
          <div data-side-document><dt>{{ documentKind(masked) }}</dt><dd>{{ masked }}</dd></div>
        }
        <div><dt>Chave Pix</dt><dd>{{ s.pixKeyMasked ?? 'Não cadastrada' }}</dd></div>
        <div><dt>Carros no período</dt><dd>{{ s.cars.length }}</dd></div>
        <div><dt>Administradora</dt><dd>{{ administrator() }}</dd></div>
      </dl>
    </app-list-group>

    @if (toPay()) {
      <app-page-card title="Quem faz o Pix é você" data-side-who-pays>
        <div class="flex flex-col gap-3 p-4 text-base text-fg-muted text-pretty sm:p-6">
          <p>O MyCarsHub não transfere o dinheiro. Pague pelo seu banco, volte aqui e marque como repassado.</p>
          <p>
            Depois de marcar, os valores do {{ s.period.frequency === 'MONTHLY' ? 'mês' : 'período' }} ficam travados e
            dá para anexar o comprovante.
          </p>
        </div>
      </app-page-card>
    }
  `,
})
export class StatementSide {
  readonly statement = input.required<PeriodStatement>();
  readonly administrator = input.required<string>();
  readonly details = input<PayoutDetails | null>(null);
  readonly receipt = input<ReceiptView | null>(null);
  readonly receiptLoading = input(false);
  /** Quem só vê repasses não faz o Pix nem marca. */
  readonly readOnly = input(false);
  private readonly today = todayInBusinessTz();
  protected readonly documentKind = documentKind;

  protected readonly account = computed(() => statementAccount(this.statement()));
  protected readonly total = computed(() => formatBRL(this.statement().totalCents));
  /** Só enquanto há o que pagar: repassado ou sem nada a repassar, o aviso não ajuda. */
  protected readonly toPay = computed(() => {
    const state = statementState(this.statement(), this.today);
    if (this.readOnly()) return false;
    return state === 'open' || state === 'early' || state === 'ready';
  });
  protected readonly note = computed(() => {
    const s = this.statement();
    if (s.rentCents === 0 && s.feeCents !== 0) {
      return `Sem aluguel neste período. A taxa fixa de administração de ${formatBRL(s.feeCents)} entra mesmo assim.`;
    }
    return s.totalCents < 0
      ? 'O total deste período é negativo: a taxa e os descontos passaram do aluguel recebido.'
      : null;
  });
  protected readonly receiptName = computed(() => this.details()?.receipt?.name ?? 'Comprovante');
  protected readonly receiptDetail = computed(() => {
    const at = this.details()?.receipt?.attachedAt;
    const kind = this.receipt()?.image ? 'Foto' : 'PDF';
    return at ? `${kind}, enviado ${changeWhen(at, this.today).replace(/^(?=\d)/, 'em ')}` : kind;
  });
}
