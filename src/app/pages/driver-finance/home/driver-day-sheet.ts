import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { MembersSheet } from '../../company-settings/members/members-sheet';
import { UiNext } from '../../../services/ui-next.service';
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
  imports: [BottomSheet, LoadFailed, MembersSheet, NgTemplateOutlet],
  template: `
    @if (next()) {
      @if (day(); as d) {
        <app-bottom-sheet [title]="d.title" subtitle="Detalhes do dia" (closed)="closed.emit()">
          @if (state() !== 'ready') {
            <ng-container [ngTemplateOutlet]="waiting" />
          } @else {
            <dl class="m-0 grid grid-cols-2 gap-3 pb-4 tabular-nums">
              <div>
                <dt class="text-sm text-fg-muted">Ganhos</dt>
                <dd class="m-0 text-xl/7 whitespace-nowrap text-fg">{{ d.income }}</dd>
              </div>
              <div>
                <dt class="text-sm text-fg-muted">Saídas</dt>
                <dd class="m-0 text-xl/7 whitespace-nowrap text-fg">{{ d.out }}</dd>
              </div>
            </dl>
            <ul class="m-0 list-none p-0">
              @for (e of d.events; track $index) {
                <li>
                  @if (e.ledgerId) {
                    <button
                      type="button"
                      (click)="edit.emit(e.ledgerId)"
                      [attr.aria-label]="'Editar: ' + e.kind + ', ' + e.value"
                      class="press flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-field py-1.5 text-left focus-visible:outline-2 focus-visible:outline-primary-500"
                    >
                      <ng-container [ngTemplateOutlet]="entry" [ngTemplateOutletContext]="{ $implicit: e }" />
                    </button>
                  } @else {
                    <div class="flex min-h-14 items-center justify-between gap-3 py-1.5">
                      <ng-container [ngTemplateOutlet]="entry" [ngTemplateOutletContext]="{ $implicit: e }" />
                    </div>
                  }
                </li>
              } @empty {
                <li class="py-6 text-center text-base text-fg-muted">Nenhum evento neste dia.</li>
              }
            </ul>
          }
        </app-bottom-sheet>
      }
    } @else {
      <app-members-sheet
        [open]="day() !== null"
        [title]="day()?.title ?? ''"
        subtitle="Detalhes do dia"
        (closed)="closed.emit()"
      >
        @if (state() !== 'ready') {
          <ng-container [ngTemplateOutlet]="waiting" />
        } @else if (day(); as d) {
          <dl
            class="m-0 px-4 py-3 grid grid-cols-2 gap-3 border-b border-edge-soft"
          >
            <div>
              <dt [class]="ui.EYEBROW">
                Ganhos
              </dt>
              <dd
                class="m-0 text-sm font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
              >
                {{ d.income }}
              </dd>
            </div>
            <div>
              <dt [class]="ui.EYEBROW">
                Saídas
              </dt>
              <dd class="m-0 text-sm font-semibold tabular-nums" [class]="ink.out">
                {{ d.out }}
              </dd>
            </div>
          </dl>
          <ul class="m-0 list-none p-4 flex flex-col gap-3">
            @for (e of d.events; track $index) {
              <li>
                @if (e.ledgerId) {
                  <button
                    type="button"
                    (click)="edit.emit(e.ledgerId)"
                    [attr.aria-label]="'Editar: ' + e.kind + ', ' + e.value"
                    class="w-full text-left border border-edge rounded-xl p-3 flex items-start justify-between gap-2 bg-surface cursor-pointer
                       hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    <span class="flex flex-col min-w-0">
                      <span class="text-xs font-medium" [class]="ink[e.tone]">{{
                        e.kind
                      }}</span>
                      <span class="text-sm text-fg">{{ e.label }}</span>
                    </span>
                    <span
                      class="text-sm font-semibold whitespace-nowrap tabular-nums"
                      [class]="ink[e.tone]"
                      >{{ e.value }}</span
                    >
                  </button>
                } @else {
                  <div
                    class="border border-edge rounded-xl p-3 flex items-start justify-between gap-2"
                  >
                    <span class="flex flex-col min-w-0">
                      <span class="text-xs font-medium" [class]="ink[e.tone]">{{
                        e.kind
                      }}</span>
                      <span class="text-sm text-fg">{{ e.label }}</span>
                    </span>
                    <span
                      class="text-sm font-semibold whitespace-nowrap tabular-nums"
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
    }

    <!-- Money is ink: the word says what it is and the sign says which way it went. -->
    <ng-template #entry let-e>
      <span class="flex min-w-0 flex-col">
        <span class="text-base/6 text-fg">{{ e.label }}</span>
        <span class="text-sm/5 text-fg-muted">{{ e.kind }}</span>
      </span>
      <span class="shrink-0 text-base whitespace-nowrap text-fg tabular-nums">{{ e.value }}</span>
    </ng-template>

    <ng-template #waiting>
      @if (state() === 'loading') {
        <div
          class="p-4 next:p-0 flex flex-col gap-3"
          role="status"
          aria-label="Carregando o dia"
          data-day-loading
        >
          @for (row of [1, 2, 3]; track row) {
            <div class="h-14 animate-pulse rounded-xl bg-placeholder-fill"></div>
          }
        </div>
      } @else if (state() === 'error') {
        <div class="p-4 next:p-0" data-day-error>
          <app-load-failed
            message="Não foi possível carregar este dia."
            [canGoBack]="false"
            (retry)="retry.emit()"
          />
        </div>
      }
    </ng-template>
  `,
})
export class DriverDaySheet {
  readonly day = input.required<DayDetail | null>();
  /** The day's month is read apart when the calendar does not have it. */
  readonly state = input<LoadState>('ready');
  readonly closed = output<void>();
  readonly retry = output<void>();
  readonly edit = output<string>();

  protected readonly next = inject(UiNext).on;
  protected readonly ui = ui;
  protected readonly ink = INK;
}
