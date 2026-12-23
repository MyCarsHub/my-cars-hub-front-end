import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, switchMap, tap } from 'rxjs';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { UiNext } from '../../../services/ui-next.service';
import { DriverCharge } from '../../../types/driver-charges.types';
import { chargeStatusInfo } from '../../../types/rental.types';
import { groupDriverCharges, regularizingCharges } from '../../../utils/driver-charges';
import { liveDay } from '../../../utils/live-day';
import { DRIVER_RENTAL_TODAY, dayMonth, daysBetween, money, plural } from './driver-rental-view';

/**
 * The notice at the top of the driver's dashboard: HIS overdue charges and how late the oldest one
 * is. Today's look is rose and shows the total, summed here; the new one is a card like the others,
 * with the amount of the oldest charge as the server sent it, because there is no total to show. "Pagar agora" takes him to his rental, where the Pix popup
 * lives (one place to pay).
 *
 * Reads `GET /v1/rentals/{id}/charges`, which only answers for the caller's own rental, so it
 * can never show another driver's debt. It stays silent while loading, on error (the
 * "Aluguel da semana" card beside it already offers a retry) and when nothing is overdue.
 */
@Component({
  selector: 'app-driver-overdue-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PageCard, RouterLink, StatusChip],
  template: `
    @if (next() && view(); as v) {
      <app-page-card [title]="v.pay ? v.pay.heading : 'Cobrança em regularização'" data-driver-overdue-notice>
        @if (v.pay) {
          <app-status-chip cardActions size="sm" [colorClass]="v.pay.chip.chip">{{ v.pay.chip.label }}</app-status-chip>
        }
        <div class="space-y-4 px-card pb-card sm:px-6">
          <div class="flex flex-col gap-1.5">
            @if (v.pay; as s) {
              <p class="m-0 text-xl/7 text-fg tabular-nums text-pretty" data-notice-amount>{{ s.oldest }}</p>
              <p class="m-0 text-base/6 text-fg-muted" data-notice-late>{{ s.lateNote }}</p>
            }
            @if (v.regularizing; as r) {
              <p class="m-0 text-base/6 text-fg-muted" data-notice-regularizing>{{ r.text }}</p>
            }
          </div>
          @if (v.pay) {
            <a appButton="primary" [routerLink]="['/alugueis', rentalId()]" data-pay-now>
              <app-icon name="money" [size]="20" /> Pagar agora
            </a>
          }
        </div>
      </app-page-card>
    } @else if (view(); as v) {
      <section
        class="flex items-center gap-3 px-3.5 py-2.5 min-h-14 rounded-xl border bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200
              "
        aria-label="Cobranças em atraso"
        data-driver-overdue-notice
      >
        <span
          class="shrink-0 size-9 rounded-[10px] flex items-center justify-center bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300"
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16h.01" />
          </svg>
        </span>
        <span class="flex-1 min-w-0 flex flex-col">
          @if (v.pay; as s) {
            <span class="text-xs font-medium opacity-80" data-notice-title>{{ s.title }}</span>
            <span class="text-base font-semibold tabular-nums" data-notice-amount>{{ s.amount }}</span>
            <span class="text-xs opacity-80" data-notice-late>{{ s.late }}</span>
          }
          @if (v.regularizing; as r) {
            <span
              class="text-sm"
              [class.mt-1]="v.pay"
              [class.font-medium]="!v.pay"
              [class.opacity-80]="v.pay"
              data-notice-regularizing
              >{{ r.text }}</span
            >
          }
        </span>
        @if (v.pay) {
          <a
            [routerLink]="['/alugueis', rentalId()]"
            data-pay-now
            class="shrink-0 min-h-11 px-4 inline-flex items-center rounded-xl bg-rose-700 dark:bg-rose-400 text-white dark:text-rose-950 text-sm font-semibold hover:bg-rose-800 dark:hover:bg-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
          >
            Pagar agora
          </a>
        }
      </section>
    }
  `,
})
export class DriverOverdueNotice {
  readonly rentalId = input.required<string>();

  protected readonly next = inject(UiNext).on;
  /** There is something late he can pay from here: whoever is beside does not ask for it again. */
  readonly overdue = computed(() => this.summary() !== null);

  private readonly service = inject(DriverRentalChargesService);
  private readonly document = inject(DOCUMENT);

  private readonly day = liveDay(inject(DRIVER_RENTAL_TODAY));
  private readonly today = this.day.today;
  private readonly charges = signal<DriverCharge[]>([]);

  /**
   * `null` when there is nothing to say (the notice is not drawn at all). `pay` is the overdue
   * money he can pay (with the one "Pagar agora"); `regularizing` is the FAILED ones the landlord
   * is sorting out, which carry neither a button nor a link.
   */
  protected readonly view = computed(() => {
    const pay = this.summary();
    const failed = regularizingCharges(this.charges(), this.today());
    const regularizing =
      failed.length === 0
        ? null
        : {
            text:
              failed.length === 1
                ? 'Esta cobrança está sendo regularizada pela locadora'
                : 'Estas cobranças estão sendo regularizadas pela locadora',
          };
    return pay || regularizing ? { pay, regularizing } : null;
  });

  private readonly summary = computed(() => {
    const overdue = groupDriverCharges(this.charges(), this.today()).overdue;
    if (overdue.length === 0) return null;
    const total = overdue.reduce((sum, c) => sum + c.amount, 0);
    // `overdue` is sorted oldest first; a charge with no due date has no "days" to count.
    const oldest = overdue.find((c) => c.dueDate !== null)?.dueDate ?? null;
    const days = oldest ? Math.max(daysBetween(oldest, this.today()), 0) : 0;
    const many = overdue.length > 1;
    // The same charge the rental page opens to pay.
    const first = overdue[0];
    return {
      title: plural(overdue.length, 'cobrança atrasada', 'cobranças atrasadas'),
      amount: money(total),
      chip: chargeStatusInfo(first, this.today()),
      heading: many ? `${overdue.length} cobranças em atraso` : 'Cobrança em atraso',
      oldest:
        (many && first.dueDate ? 'A mais antiga: ' : '') +
        money(first.amount) +
        (first.dueDate ? `, venceu em ${dayMonth(first.dueDate)}` : ', sem data de vencimento'),
      lateNote: first.dueDate
        ? `${plural(days, 'dia', 'dias')} de atraso. Pode incluir multa e juros.`
        : 'Pode incluir multa e juros.',
      late: oldest
        ? `${plural(days, 'dia', 'dias')} de atraso${overdue.length > 1 ? ' na mais antiga' : ''}`
        : 'Pode incluir multa e juros',
    };
  });

  private readonly load$ = new Subject<string>();

  constructor() {
    this.load$
      .pipe(
        tap(() => this.day.refresh()),
        switchMap((id) => this.service.list(id).pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(),
      )
      .subscribe((list) => this.charges.set(list));

    effect(() => this.load$.next(this.rentalId()));

    const onVisible = (): void => {
      if (this.document.visibilityState === 'visible') this.load$.next(this.rentalId());
    };
    this.document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() =>
      this.document.removeEventListener('visibilitychange', onVisible),
    );
  }
}
