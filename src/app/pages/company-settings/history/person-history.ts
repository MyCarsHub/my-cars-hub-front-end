import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { AccessService } from '../../../services/access.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { CompanyHistoryService } from '../../../services/company-history.service';
import { SessionService } from '../../../services/session.service';
import type { PersonHistoryResponse } from '../../../types/company-history.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { shiftMonth } from '../../../utils/expenses-view';
import { FROM_PARAM, PERSON_PARAM, TO_PARAM } from './history-filters';
import { HistoryChangeText, HistoryDisc } from './history-parts';
import { HISTORY_ROUTE, historyRow, momentOf } from './history-view';
import { readsHistory } from './people-tabs';

/** What a person did, in their sheet of Membros: this month, the last act and the latest three. */
@Component({
  selector: 'app-person-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BrlPipe, Button, HistoryChangeText, HistoryDisc, RouterLink],
  host: { class: 'block empty:hidden' },
  template: `
    @if (data(); as history) {
      <dl class="grid grid-cols-2 gap-3" data-person-numbers>
        <div
          class="flex flex-col-reverse justify-end rounded-3xl bg-brand-blue p-4 text-on-brand-blue"
        >
          <dt class="text-sm">{{ history.actionsThisMonth === 1 ? 'ação' : 'ações' }} no mês</dt>
          <dd class="text-3xl font-light tracking-tight tabular-nums">
            {{ history.actionsThisMonth }}
          </dd>
        </div>
        <div class="flex flex-col-reverse justify-end rounded-3xl bg-canvas p-4 dark:bg-fg/[0.07]">
          @if (last(); as moment) {
            <dt class="text-sm text-fg-muted">última ação, {{ moment.near }}</dt>
            <dd class="text-3xl font-light tracking-tight tabular-nums">{{ moment.time }}</dd>
          } @else {
            <dt class="text-sm text-fg-muted">última ação</dt>
            <dd class="text-3xl font-light tracking-tight">Nenhuma</dd>
          }
        </div>
      </dl>
      @if (rows().length > 0) {
        <h3 class="mt-4 mb-2 px-1 text-sm text-fg-muted">Últimas ações</h3>
        <ul class="grid gap-4 px-1" data-person-latest>
          @for (row of rows(); track row.key) {
            <li class="flex items-start gap-3.5">
              <app-history-disc [icon]="row.icon" [money]="row.money" />
              <div class="min-w-0 grow text-sm/5">
                <p class="flex flex-wrap justify-between gap-x-3 text-base/5.5 text-fg">
                  <span class="min-w-0">{{ row.entry.action }}</span>
                  @if (row.entry.amountCents !== null) {
                    <span class="whitespace-nowrap tabular-nums">{{
                      row.entry.amountCents | brl
                    }}</span>
                  }
                </p>
                @if (row.label) {
                  <p class="mt-0.5 text-fg-body wrap-anywhere">{{ row.label }}</p>
                }
                @if (row.change; as change) {
                  <app-history-change class="block" [change]="change" />
                }
                <p class="text-fg-muted tabular-nums">{{ row.when }}</p>
              </div>
            </li>
          }
        </ul>
        <a
          appButton="neutral"
          full
          class="mt-4"
          data-person-activity
          [routerLink]="route"
          [queryParams]="address()"
          >Ver toda a atividade</a
        >
      }
    } @else if (error(); as message) {
      <app-alert-banner variant="error">
        <p>{{ message }}</p>
        <button appButton="neutral" type="button" class="mt-3" data-person-retry (click)="load()">
          Tentar de novo
        </button>
      </app-alert-banner>
    } @else if (reads()) {
      <div role="status" aria-label="Carregando a atividade" class="grid grid-cols-2 gap-3">
        <div
          class="h-22 animate-pulse rounded-3xl bg-placeholder-fill motion-reduce:animate-none"
        ></div>
        <div
          class="h-22 animate-pulse rounded-3xl bg-placeholder-fill motion-reduce:animate-none"
        ></div>
      </div>
    }
  `,
})
export class PersonHistory implements OnInit {
  private readonly service = inject(CompanyHistoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);

  readonly personId = input.required<string>();

  protected readonly route = HISTORY_ROUTE;
  protected readonly reads = signal(readsHistory(inject(AccessService), inject(SessionService)));
  protected readonly data = signal<PersonHistoryResponse | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly last = computed(() => momentOf(this.data()?.lastActionAt ?? null));
  protected readonly rows = computed(() =>
    (this.data()?.latest ?? []).map((entry, i) => ({
      ...historyRow(entry, i),
      when: momentOf(entry.occurredAt)?.words ?? '',
    })),
  );
  /** The month of the last act, when it is not this one: the page would open empty. */
  protected readonly address = computed(() => {
    const month = this.last()?.day.slice(0, 7);
    const person = { [PERSON_PARAM]: this.personId() };
    if (!month || month === todayInBusinessTz().slice(0, 7)) return person;
    const end = new Date(`${shiftMonth(month, 1)}-01T00:00:00Z`);
    end.setUTCDate(0);
    return {
      ...person,
      [FROM_PARAM]: `${month}-01`,
      [TO_PARAM]: end.toISOString().slice(0, 10),
    };
  });

  ngOnInit(): void {
    if (this.reads()) this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.service
      .person(this.personId())
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (history) => this.data.set(history),
        error: (error: unknown) => {
          const message = this.apiErrors.messageFor(error, 'A atividade desta pessoa não abriu.');
          // Nothing to try again: the server does not open it to this session.
          if (error instanceof HttpErrorResponse && error.status === 403) this.reads.set(false);
          else this.error.set(message);
        },
      });
  }
}
