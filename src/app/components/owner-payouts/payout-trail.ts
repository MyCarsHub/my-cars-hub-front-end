import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { PayoutChange } from '../../types/owner-payout-edit.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { changeView } from '../../utils/payout-edit-view';
import { ListGroup, ListRow } from '../core/list-group/list-group';

const FIRST = 4;

/** Quem marcou e quem mudou o repasse, do mais novo para o mais antigo. Só a empresa vê. */
@Component({
  selector: 'app-payout-trail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup, ListRow],
  host: { class: 'block' },
  template: `
    @if (changes().length > 0) {
      <app-list-group heading="Quem marcou e quem mudou" flushTop data-payout-trail>
        @for (c of rows(); track $index) {
          <div appListRow data-trail-row>
            <span class="t">
              <b>{{ c.title }}</b>
              <small>{{ c.who }}</small>
              @for (line of c.lines; track line) { <small class="tabular-nums break-words">{{ line }}</small> }
            </span>
          </div>
        }
        @if (hidden() > 0) {
          <button appListRow type="button" data-trail-more (click)="all.set(true)">
            <span class="t"><b>Ver mais {{ hidden() }}</b></span>
          </button>
        }
      </app-list-group>
    }
  `,
})
export class PayoutTrail {
  readonly changes = input.required<readonly PayoutChange[]>();

  protected readonly all = signal(false);
  private readonly today = todayInBusinessTz();
  protected readonly rows = computed(() => {
    const changes = this.changes();
    return (this.all() ? changes : changes.slice(0, FIRST)).map((c) => changeView(c, this.today));
  });
  protected readonly hidden = computed(() => (this.all() ? 0 : Math.max(0, this.changes().length - FIRST)));
}
