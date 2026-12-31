import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../components/core/button/button';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { BrlPipe } from '../../pipes/brl.pipe';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import type { PayoutDue } from '../../types/owner-period.types';
import { periodWord } from '../../utils/owner-payout-now';
import { dayMonth } from '../../utils/payout-periods';

/** Quantos aparecem antes do "Ver mais". */
const FIRST = 3;

/**
 * "Repasses a fazer" em cima da lista de Proprietários: a quem falta repassar e desde quando, só com
 * o lembrete ligado e o dia dele já chegado, de qualquer ritmo e período. Sem nada, ou num back
 * anterior, a página fica como antes.
 */
@Component({
  selector: 'app-owners-payouts-due',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlPipe, Button, ListChevron, ListGroup, ListRow, RouterLink],
  host: { class: 'block empty:hidden' },
  template: `
    @if (due().length > 0) {
      <app-list-group heading="Repasses a fazer" headInside data-payouts-due>
        @for (d of shown(); track d.ownerId + d.period.key + d.complement) {
          <a appListRow data-payout-due [routerLink]="['/proprietarios', d.ownerId, 'repasse']" [queryParams]="{ periodo: d.period.key }">
            <span class="t"><b>{{ d.ownerName }}</b><small class="tabular-nums">{{ since(d) }}</small></span>
            <span class="v text-fg!">{{ d.amountCents | brl }}</span>
            <app-list-chevron />
          </a>
        }
        @if (hidden() > 0) {
          <div class="px-card pt-2">
            <button type="button" appButton="neutral" small (click)="all.set(true)" data-payouts-due-all>Ver mais {{ hidden() }}</button>
          </div>
        }
      </app-list-group>
    }
  `,
})
export class OwnersPayoutsDue {
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);

  /** Muda quando a página recarrega (marcou, excluiu): a lista é lida de novo. */
  readonly version = input(0);

  protected readonly due = signal<readonly PayoutDue[]>([]);
  protected readonly all = signal(false);
  protected readonly shown = computed(() => (this.all() ? this.due() : this.due().slice(0, FIRST)));
  protected readonly hidden = computed(() => this.due().length - this.shown().length);

  constructor() {
    effect((onCleanup) => {
      this.version();
      const reading = untracked(() =>
        this.periods.due().subscribe({
          next: (due) => this.due.set(due),
          error: (err: unknown) => this.apiErrors.claim(err),
        }),
      );
      onCleanup(() => reading.unsubscribe());
    });
  }

  /** "Aluguel recebido em 02/12. Repasse de 28/12 a 03/01." */
  protected since(d: PayoutDue): string {
    const what = d.complement ? 'Diferença do repasse' : 'Repasse';
    return `Aluguel recebido em ${dayMonth(d.receivedOn)}. ${what} de ${periodWord(d.period)}.`;
  }
}
