import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { splitFigure } from '../../../components/kpi-card/kpi-figure';
import { formatBRL } from '../../../types/dashboard.types';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { fullDate } from '../../../utils/owners-view';
import { payoutState, periodWord } from '../../../utils/owner-payout-now';
import { addDays } from '../../../utils/payout-periods';

/**
 * O topo da prestação de contas no visual novo: quanto, para quem e quando dá para marcar. Fica fora
 * da folha impressa. No celular a ação mora na barra de baixo; no computador, aqui.
 */
@Component({
  selector: 'app-statement-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <section
      class="enter-up rounded-card bg-primary-500 p-card text-white lg:p-8"
      aria-labelledby="statement-hero-title"
      data-statement-hero
    >
      <h2 id="statement-hero-title" class="text-base font-normal">{{ title() }}</h2>
      <p
        class="mt-1.5 text-[length:calc(var(--text-figure)*7/6)] leading-figure font-medium tracking-figure tabular-nums whitespace-nowrap"
        data-statement-hero-value
      >
        <span class="text-unit tracking-normal">{{ figure().sign }}{{ figure().lead }}</span
        >{{ figure().main }}<span class="text-unit tracking-normal">{{ figure().tail }}</span>
      </p>
      <p class="mt-3 text-base text-pretty" data-statement-hero-line>{{ line() }}</p>
      @if (state() === 'ready' && !statement().settledLater) {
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
    </section>
  `,
})
export class StatementHero {
  readonly statement = input.required<PeriodStatement>();
  readonly today = input.required<string>();
  readonly mark = output<void>();

  protected readonly state = computed(() =>
    payoutState({ status: this.statement().status, end: this.statement().period.end }, this.today()),
  );
  protected readonly title = computed(() => {
    const s = this.statement();
    const name = s.ownerName.trim().split(/\s+/)[0];
    return s.status === 'PAID' ? `Repassado para ${name}` : `A repassar para ${name}`;
  });
  protected readonly figure = computed(() => {
    const s = this.statement();
    return splitFigure(formatBRL(s.paidAmountCents ?? s.totalCents));
  });
  protected readonly line = computed(() => {
    const s = this.statement();
    if (s.settledLater) return 'Os itens deste período entraram em um repasse posterior.';
    switch (this.state()) {
      case 'paid':
        return `Repasse realizado em ${fullDate(s.paidOn)}. Os valores estão congelados: para corrigir o dia, o valor ou o comprovante, use Editar repasse nos 3 pontos.`;
      case 'ready':
        return 'O período fechou. Faça o Pix pelo seu banco e marque como repassado.';
      case 'none':
        return 'Nada foi recebido neste período, então não há repasse.';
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
