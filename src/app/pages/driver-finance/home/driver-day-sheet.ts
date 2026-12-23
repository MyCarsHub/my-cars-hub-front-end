import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { MembersSheet } from '../../company-settings/members/members-sheet';
import type { dayModel } from '../driver-dashboard.model';
import type { LoadState } from '../driver-finance.types';
import * as ui from '../driver-finance.ui';

export type DayDetail = ReturnType<typeof dayModel>;

const INK = {
  in: 'text-emerald-700 dark:text-emerald-300',
  out: 'text-red-700 dark:text-red-300', // gate-ok: fe-banned-palette moved from driver-dashboard.html, today's look must not move a pixel
  due: 'text-amber-700 dark:text-amber-300',
} as const;

/** One day of the driver: what came in, what went out and each entry. His own entries open to edit. */
@Component({
  selector: 'app-driver-day-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoadFailed, MembersSheet],
  template: `
    <app-members-sheet
      [open]="day() !== null"
      [title]="day()?.title ?? ''"
      subtitle="Detalhes do dia"
      (closed)="closed.emit()"
    >
      @if (state() === 'loading') {
        <div
          class="p-4 next:px-0 flex flex-col gap-3"
          role="status"
          aria-label="Carregando o dia"
          data-day-loading
        >
          @for (row of [1, 2, 3]; track row) {
            <div class="h-14 animate-pulse rounded-xl bg-placeholder-fill"></div>
          }
        </div>
      } @else if (state() === 'error') {
        <div class="p-4 next:px-0" data-day-error>
          <app-load-failed
            message="Não foi possível carregar este dia."
            [canGoBack]="false"
            (retry)="retry.emit()"
          />
        </div>
      } @else if (day(); as d) {
        <dl
          class="m-0 px-4 py-3 grid grid-cols-2 gap-3 border-b border-edge-soft next:border-0 next:px-0 next:pb-5"
        >
          <div>
            <dt
              [class]="
                ui.EYEBROW +
                ' next:text-sm next:normal-case next:tracking-normal next:text-fg-muted'
              "
            >
              Ganhos
            </dt>
            <dd
              class="m-0 text-sm next:text-base font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
            >
              {{ d.income }}
            </dd>
          </div>
          <div>
            <dt
              [class]="
                ui.EYEBROW +
                ' next:text-sm next:normal-case next:tracking-normal next:text-fg-muted'
              "
            >
              Saídas
            </dt>
            <dd class="m-0 text-sm next:text-base font-semibold tabular-nums" [class]="ink.out">
              {{ d.out }}
            </dd>
          </div>
        </dl>
        <ul class="m-0 list-none p-4 flex flex-col gap-3 next:px-0 next:gap-1">
          @for (e of d.events; track $index) {
            <li>
              @if (e.ledgerId) {
                <button
                  type="button"
                  (click)="edit.emit(e.ledgerId)"
                  [attr.aria-label]="'Editar: ' + e.kind + ', ' + e.value"
                  class="w-full text-left border border-edge rounded-xl p-3 next:min-h-14 next:border-0 next:px-0 next:bg-transparent flex items-start justify-between gap-2 bg-surface cursor-pointer
                     hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <span class="flex flex-col min-w-0">
                    <span class="text-xs next:text-sm font-medium" [class]="ink[e.tone]">{{
                      e.kind
                    }}</span>
                    <span class="text-sm next:text-base text-fg">{{ e.label }}</span>
                  </span>
                  <span
                    class="text-sm next:text-base font-semibold whitespace-nowrap tabular-nums"
                    [class]="ink[e.tone]"
                    >{{ e.value }}</span
                  >
                </button>
              } @else {
                <div
                  class="border border-edge rounded-xl p-3 next:min-h-14 next:border-0 next:px-0 next:bg-transparent flex items-start justify-between gap-2"
                >
                  <span class="flex flex-col min-w-0">
                    <span class="text-xs next:text-sm font-medium" [class]="ink[e.tone]">{{
                      e.kind
                    }}</span>
                    <span class="text-sm next:text-base text-fg">{{ e.label }}</span>
                  </span>
                  <span
                    class="text-sm next:text-base font-semibold whitespace-nowrap tabular-nums"
                    [class]="ink[e.tone]"
                    >{{ e.value }}</span
                  >
                </div>
              }
            </li>
          } @empty {
            <li class="py-6 text-center text-sm text-fg-subtle">Nenhum evento neste dia.</li>
          }
        </ul>
      }
    </app-members-sheet>
  `,
})
export class DriverDaySheet {
  readonly day = input.required<DayDetail | null>();
  /** The day's month is read apart when the calendar does not have it. */
  readonly state = input<LoadState>('ready');
  readonly closed = output<void>();
  readonly retry = output<void>();
  readonly edit = output<string>();

  protected readonly ui = ui;
  protected readonly ink = INK;
}
