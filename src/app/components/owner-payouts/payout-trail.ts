import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { PayoutChange } from '../../types/owner-payout-edit.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { changeView } from '../../utils/payout-edit-view';
import { formatPlate } from '../../utils/display-format';
import { Button } from '../core/button/button';
import { Initials } from '../core/initials/initials';
import { ListGroup, ListRow } from '../core/list-group/list-group';
import { PageCard } from '../core/page-card/page-card';

const FIRST = 4;

/** Quem marcou e quem mudou o repasse, do mais novo para o mais antigo. Só a empresa vê. */
@Component({
  selector: 'app-payout-trail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Initials, ListGroup, ListRow, PageCard],
  host: { class: 'block' },
  template: `
    @if (next() && changes().length > 0) {
      <app-page-card title="Quem marcou e quem mudou" data-payout-trail>
        <div class="p-4 sm:p-6">
          <ol class="flex flex-col gap-5">
            @for (c of rows(); track $index) {
              <li class="flex gap-3" data-trail-row>
                <app-initials class="size-10! flex-none" [name]="c.name" />
                <div class="min-w-0 text-sm text-fg-soft tabular-nums wrap-anywhere">
                  <p class="text-base text-fg text-pretty">{{ c.title }}</p>
                  <p class="text-fg-muted">{{ c.who }}</p>
                  @for (line of c.lines; track line) { <p>{{ line }}</p> }
                </div>
              </li>
            }
          </ol>
          @if (hidden() > 0) {
            <button type="button" appButton="neutral" small class="mt-5" data-trail-more (click)="all.set(true)">Ver mais {{ hidden() }}</button>
          }
        </div>
      </app-page-card>
    } @else if (changes().length > 0) {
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
  protected readonly next = inject(UiNext).on;
  readonly changes = input.required<readonly PayoutChange[]>();

  protected readonly all = signal(false);
  private readonly today = todayInBusinessTz();
  protected readonly rows = computed(() => {
    const changes = this.changes();
    return (this.all() ? changes : changes.slice(0, FIRST)).map((c) => ({
      name: c.byName ?? 'Equipe',
      ...changeView(this.next() && c.plate ? { ...c, plate: formatPlate(c.plate) } : c, this.today),
    }));
  });
  protected readonly hidden = computed(() => (this.all() ? 0 : Math.max(0, this.changes().length - FIRST)));
}
