import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  DestroyRef,
  Component,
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
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { UiNext } from '../../../services/ui-next.service';
import { DriverCharge } from '../../../types/driver-charges.types';
import { groupDriverCharges } from '../../../utils/driver-charges';
import { liveDay } from '../../../utils/live-day';
import {
  DRIVER_RENTAL_TODAY,
  buildHero,
  dayMonth,
  daysBetween,
  plural,
  weekday,
} from './driver-rental-view';

/**
 * The "Aluguel da semana" card of the driver's dashboard, from the prototype: the next
 * charge (or the overdue one) in one line, and "Como pagar", which takes him to his rental
 * where the "Pagar cobrança" popup lives. Paying is NOT done from here: one place to pay.
 */
@Component({
  selector: 'app-driver-next-charge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, LoadFailed, NgTemplateOutlet, PageCard, RouterLink],
  template: `
    @if (next()) {
      <app-page-card title="Aluguel da semana" data-driver-next-charge>
        <div class="space-y-4 px-card pb-card sm:px-6">
          @if (failed()) {
            <app-load-failed message="Não foi possível carregar a próxima cobrança." [canGoBack]="false" (retry)="reload()" data-next-error />
          } @else if (!loaded()) {
            <div class="h-24 animate-pulse rounded-inner bg-placeholder-fill" aria-hidden="true"></div>
          } @else {
            <div class="flex flex-col gap-1.5">
              <p class="m-0 text-xl/7 text-fg tabular-nums text-pretty" data-next-line>{{ line() }}</p>
              <ng-container [ngTemplateOutlet]="badge" />
              @if (dueText(); as text) {
                <p class="m-0 text-base/6 text-fg-muted" data-next-due>{{ text }}</p>
              }
            </div>
            <div class="flex flex-wrap gap-2">
              @if (amount() && !overdueAbove()) {
                <a appButton="primary" [routerLink]="['/alugueis', rentalId()]" data-how-to-pay>
                  <app-icon name="money" [size]="20" /> Pagar agora
                </a>
              }
              <a appButton="neutral" [routerLink]="['/alugueis', rentalId()]" data-open-rental>
                <app-icon name="key" [size]="20" /> Ver aluguel
              </a>
            </div>
          }
        </div>
      </app-page-card>
    } @else {
    <section
      class="rounded-2xl border border-edge bg-surface shadow-sm overflow-hidden mb-4"
      aria-labelledby="driver-next-charge-title"
      data-driver-next-charge
    >
      <div class="px-4 sm:px-6 pt-5 pb-1 flex flex-col gap-1.5">
        <h2 id="driver-next-charge-title" class="text-base font-semibold text-fg-body">
          Aluguel da semana
        </h2>
        <!-- Selos (canvas de 07/12): quem monta pode pôr aqui a locadora verificada. -->
        <ng-container [ngTemplateOutlet]="badge" />
      </div>
      <div class="px-4 sm:px-6 pt-3 pb-4 sm:pb-6">
        @if (failed()) {
          <p class="text-sm text-fg-muted" data-next-error>
            Não foi possível carregar a próxima cobrança.
            <button
              type="button"
              (click)="reload()"
              class="min-h-11 inline-flex items-center font-semibold underline underline-offset-2 text-primary-700 dark:text-primary-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded-sm cursor-pointer"
            >
              Tentar novamente
            </button>
          </p>
        } @else if (!loaded()) {
          <div class="h-11 rounded-xl bg-placeholder-fill animate-pulse" aria-hidden="true"></div>
        } @else {
          <div class="flex items-center justify-between gap-3">
            <span class="flex flex-col gap-0.5 min-w-0">
              <span
                class="text-xs uppercase tracking-wide"
                [class.text-rose-700]="overdue()" [class.dark:text-rose-300]="overdue()"
                [class.text-fg-subtle]="!overdue()"
                >{{ label() }}</span
              >
              <span class="text-sm font-semibold text-fg tabular-nums" data-next-line>
                @if (amount(); as value) {
                  <span>{{ value }}</span>
                  @if (when(); as w) {
                    · {{ w }}
                  }
                } @else {
                  Nenhuma cobrança em aberto
                }
              </span>
            </span>
            <a
              [routerLink]="['/alugueis', rentalId()]"
              class="shrink-0 min-h-11 inline-flex items-center text-sm font-semibold text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded-sm"
              data-how-to-pay
            >
              {{ amount() ? 'Como pagar' : 'Ver aluguel' }}
            </a>
          </div>
        }
      </div>
    </section>
    }
    <ng-template #badge><ng-content select="[nextChargeBadge]" /></ng-template>
  `,
})
export class DriverNextCharge {
  readonly rentalId = input.required<string>();
  /** The notice above already shows what is late, with its button: this card shows what comes next. */
  readonly overdueAbove = input(false);

  private readonly service = inject(DriverRentalChargesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly document = inject(DOCUMENT);

  /** Turns over with the screen open: the card is not frozen at mount. */
  private readonly day = liveDay(inject(DRIVER_RENTAL_TODAY));
  private readonly today = this.day.today;

  private readonly charges = signal<DriverCharge[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  /** Same choice as the colored block of the rental: overdue first, then the next one. */
  private readonly hero = computed(() =>
    this.loaded()
      ? buildHero('ACTIVE', this.shown(), this.today(), { startDate: '', endDate: '' })
      : null,
  );

  private readonly shown = computed(() => {
    if (!this.overdueAbove()) return this.charges();
    const { next, upcoming } = groupDriverCharges(this.charges(), this.today());
    return next ? [next, ...upcoming] : [];
  });

  protected readonly overdue = computed(() => this.hero()?.tone === 'overdue');

  protected readonly label = computed(() =>
    this.overdue() ? 'Cobrança atrasada' : 'Próxima cobrança',
  );

  /** "R$ 650,00", or empty when nothing is open. */
  protected readonly amount = computed(() => {
    const h = this.hero();
    return h && (h.tone === 'overdue' || h.tone === 'next') ? h.value : '';
  });

  /** "terça, 13/10" / "venceu em 06/10". */
  protected readonly when = computed(() => {
    const c = this.hero()?.charge;
    if (!c?.dueDate) return '';
    return this.overdue()
      ? `venceu em ${dayMonth(c.dueDate)}`
      : `${weekday(c.dueDate)}, ${dayMonth(c.dueDate)}`;
  });

  protected readonly next = inject(UiNext).on;

  /** "R$ 650,00 no sábado, 26/12" / "R$ 650,00, venceu em 19/12". */
  protected readonly line = computed(() => {
    const value = this.amount();
    const due = this.hero()?.charge?.dueDate;
    if (!value) return `Nenhuma ${this.overdueAbove() ? 'outra ' : ''}cobrança em aberto`;
    if (!due) return value;
    if (this.overdue()) return `${value}, venceu em ${dayMonth(due)}`;
    const day = weekday(due);
    return `${value} ${day === 'sábado' || day === 'domingo' ? 'no' : 'na'} ${day}, ${dayMonth(due)}`;
  });

  protected readonly dueText = computed(() => {
    const due = this.hero()?.charge?.dueDate;
    if (!this.amount()) return '';
    if (!due) return 'Sem data de vencimento definida.';
    const days = daysBetween(this.today(), due);
    if (days < 0) return `${plural(-days, 'dia', 'dias')} de atraso. Pode incluir multa e juros.`;
    return days === 0 ? 'Vence hoje.' : `Vence em ${plural(days, 'dia', 'dias')}.`;
  });

  private readonly load$ = new Subject<string>();

  constructor() {
    this.load$
      .pipe(
        tap(() => {
          this.failed.set(false);
          this.day.refresh();
        }),
        switchMap((id) =>
          this.service.list(id).pipe(
            catchError((err: unknown) => {
              this.apiErrors.claim(err);
              this.failed.set(true);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((list) => {
        this.charges.set(list);
        this.loaded.set(true);
      });

    effect(() => {
      const id = this.rentalId();
      this.loaded.set(false);
      this.load$.next(id);
    });

    const onVisible = (): void => {
      if (this.document.visibilityState === 'visible' && this.loaded()) {
        this.load$.next(this.rentalId());
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() =>
      this.document.removeEventListener('visibilitychange', onVisible),
    );
  }

  protected reload(): void {
    this.load$.next(this.rentalId());
  }
}
