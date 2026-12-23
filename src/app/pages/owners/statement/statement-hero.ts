import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { PayoutHero } from '../../../components/owner-payouts/payout-hero';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { fullDate } from '../../../utils/owners-view';
import {
  heroLook,
  nothingDueLine,
  periodWord,
  statementState,
} from '../../../utils/owner-payout-now';
import { addDays } from '../../../utils/payout-periods';

/**
 * O topo da prestação de contas no visual novo: quanto, para quem e quando dá para marcar. Fica fora
 * da folha impressa. No celular a ação mora na barra de baixo; no computador, aqui.
 */
@Component({
  selector: 'app-statement-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, PayoutHero],
  host: { class: 'block' },
  template: `
    <app-payout-hero
      titleId="statement-hero-title"
      [title]="title()"
      [cents]="cents()"
      [state]="look()"
      data-statement-hero
    >
      <p class="mt-3 text-base text-pretty" data-statement-hero-line>{{ line() }}</p>
      @if (state() === 'ready') {
        <button
          type="button"
          data-statement-hero-mark
          (click)="mark.emit()"
          class="press mt-4 hidden min-h-action cursor-pointer items-center gap-2 rounded-button bg-black px-5 text-base
                 font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white lg:inline-flex"
        >
          <app-icon name="check" [size]="20" />Marcar como repassado
        </button>
      }
    </app-payout-hero>
  `,
})
export class StatementHero {
  readonly statement = input.required<PeriodStatement>();
  readonly today = input.required<string>();
  readonly mark = output<void>();

  protected readonly state = computed(() => statementState(this.statement(), this.today()));
  protected readonly look = computed(() => heroLook(this.state()));
  protected readonly title = computed(() => {
    const s = this.statement();
    if (s.settledLater) return 'Repassado em outro período';
    const name = s.ownerName.trim().split(/\s+/)[0];
    if (this.state() === 'none') return `Nada a repassar para ${name}`;
    return this.state() === 'paid' ? `Repassado para ${name}` : `A repassar para ${name}`;
  });
  protected readonly cents = computed(() => this.statement().paidAmountCents ?? this.statement().totalCents);
  protected readonly line = computed(() => {
    const s = this.statement();
    if (s.settledLater) return 'Os itens deste período entraram em um repasse posterior.';
    switch (this.state()) {
      case 'paid':
        return `Repasse realizado em ${fullDate(s.paidOn)}. Os valores estão congelados: para corrigir o dia, o valor ou o comprovante, use Editar repasse nos 3 pontos.`;
      case 'ready':
        return 'O período fechou. Faça o Pix pelo seu banco e marque como repassado.';
      case 'none':
        return nothingDueLine(s);
      default: {
        const word = periodWord(s.period);
        const subject = word.includes('/') ? 'O período' : word[0].toUpperCase() + word.slice(1);
        return (
          `${subject} ainda está aberto e o valor pode mudar. ` +
          `A partir de ${fullDate(addDays(s.period.end, 1))} você marca como repassado.`
        );
      }
    }
  });
}
