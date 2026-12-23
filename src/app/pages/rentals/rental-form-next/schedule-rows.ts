import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import type { ChargeScheduleRow, ChargeScheduleSummary } from '../rental-preflight';

/** As cobranças que o servidor vai criar: o resumo em poucas linhas e, ao pedir, a lista inteira. */
@Component({
  selector: 'app-rf-schedule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: { class: 'block space-y-3', 'data-testid': 'charge-schedule' },
  template: `
    <div class="space-y-1 text-base text-fg-muted" data-testid="charge-schedule-summary">
      <h3 class="text-base text-fg">Cobranças previstas</h3>
      <p>{{ summary().headline }}</p>
      @if (summary().dates; as dates) {
        <p>{{ dates }}</p>
      }
      @if (summary().charges; as charges) {
        <p>{{ charges }}</p>
      }
      @if (summary().deposit; as deposit) {
        <p>{{ deposit }}</p>
      }
      @for (line of summary().differences; track line) {
        <p class="text-fg">{{ line }}</p>
      }
    </div>
    @if (summary().hasMore) {
      <button
        type="button"
        appButton="outline"
        full
        aria-controls="charge-schedule-list"
        data-testid="charge-schedule-toggle"
        [attr.aria-expanded]="expanded()"
        (click)="toggled.emit()"
      >
        {{ expanded() ? 'Ocultar as cobranças' : 'Ver todas as ' + summary().total + ' cobranças' }}
      </button>
      <ul id="charge-schedule-list" class="space-y-4" [hidden]="!expanded()">
        @if (expanded()) {
          @for (row of rows(); track row.key) {
            <li class="flex items-start justify-between gap-4 text-base" data-testid="charge-schedule-row">
              <span class="min-w-0">
                <span class="block text-fg">{{ row.title }}, vence {{ row.due }}</span>
                <span class="block text-sm text-fg-muted">
                  @if (row.fine; as fine) {
                    {{ fine }}, {{ row.interest }},
                  }
                  {{ row.destination }}
                </span>
              </span>
              <span class="flex-none whitespace-nowrap text-fg tabular-nums">{{ row.amount }}</span>
            </li>
          }
        }
      </ul>
    }
  `,
})
export class ScheduleRows {
  readonly summary = input.required<ChargeScheduleSummary>();
  readonly rows = input<readonly ChargeScheduleRow[]>([]);
  readonly expanded = input(false);
  readonly toggled = output<void>();
}
