import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, Subject, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { DriverDaySheet } from './home/driver-day-sheet';
import { DriverHome } from './home/driver-home';
import type { DriverHomeView } from './home/driver-home.model';
import { UiNext } from '../../services/ui-next.service';
import { inOwnSpace } from '../../services/own-space';
import { SessionService } from '../../services/session.service';
import { OwnCarHomeCard } from '../driver-owner/car/own-car-home-card';
import {
  DASHBOARD_PRESETS,
  DashboardPreset,
  addDays,
  addMonths,
  brl,
  brlShort,
  longDate,
  monthLabel,
  monthStart,
  presetRange,
} from './driver-finance.calc';
import {
  DashboardInput,
  WEEK_CHART_HEIGHT,
  alertsModel,
  calendarModel,
  carModel,
  dayModel,
  goalsModel,
  heroModel,
  periodModel,
  weekModel,
} from './driver-dashboard.model';
import { DriverFinanceClock } from './driver-finance.clock';
import { DRIVER_FINANCE_LINKS, DriverFinanceSource, toDashboard } from './driver-finance.source';
import {
  DriverCalendarData,
  DriverDashboardData,
  DriverFinanceContext,
  LedgerItem,
  LoadState,
} from './driver-finance.types';
import * as ui from './driver-finance.ui';
import { DriverNextCharge } from '../driver-area/rental/driver-next-charge';
import { DriverOverdueNotice } from '../driver-area/rental/driver-overdue-notice';
import { LedgerEntrySheet } from './ledger-entry-sheet';
import { ArrowSelect } from './arrow-select';
import { PlatePipe } from '../../pipes/plate.pipe';
import { DriverCompanyBadge } from '../../components/achievements/driver-company-badge';
import { injectAchievementsEnabled } from '../../services/achievements-gate';
import { PageTop } from '../../components/layout/page-top/page-top';
import { DockStore, offerDockAction } from '../../components/core/dock/dock.store';

const WEEKDAY_HEAD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Days of ledger the Dashboard keeps: rent coverage (up to a monthly period) and the week. */
const RECENT_DAYS = 31;

const NO_CONTEXT: DriverFinanceContext = { firstName: null, licenseExpiry: null, rental: null };

/** Each request supersedes the previous one; a failure comes back as `null`, never as an error. */
function latest<K, V>(requests: Subject<K>, call: (key: K) => Observable<V>) {
  return requests.pipe(
    switchMap((key) =>
      call(key).pipe(
        map((value) => ({ value: value as V | null })),
        catchError(() => of({ value: null as V | null })),
      ),
    ),
  );
}

/**
 * Dashboard do motorista — the owner's prototype (`Motorista Dashboard.dc.html`): today's
 * profit against the daily goal, the alerts the app can prove, the week, the rent
 * coverage, the period numbers (efficiency, where the money goes, best days, average per
 * ride by app), the financial calendar, goals and the car.
 *
 * The numbers are the SERVER's: `/v1/driver/dashboard` (today, goals, efficiency,
 * breakdown, weekdays, by app) and `/v1/driver/calendar`. The ledger of the last
 * `RECENT_DAYS` feeds only what the server does not compute (rent coverage since the last
 * charge, km of the week). Only the dashboard read is fatal: the profile, the recent ledger
 * and the calendar degrade in place.
 *
 * «Lançar» (hero, and the FAB on phones once the hero's button scrolled away) opens the
 * launch popup with the Ganho/Custo tabs: Lançar → valor → Salvar is three touches.
 */
@Component({
  selector: 'app-driver-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlatePipe,
    AlertBanner,
    ArrowSelect,
    DriverNextCharge,
    DriverOverdueNotice,
    LedgerEntrySheet,
    DriverDaySheet,
    DriverHome,
    OwnCarHomeCard,
    PageTop,
    RouterLink,
    DriverCompanyBadge,
  ],
  providers: [DriverFinanceClock],
  host: { class: 'block' },
  templateUrl: './driver-dashboard.html',
})
export class DriverDashboard {
  private readonly source = inject(DriverFinanceSource);
  protected readonly links = inject(DRIVER_FINANCE_LINKS);
  private readonly clock = inject(DriverFinanceClock);
  private readonly destroyRef = inject(DestroyRef);
  /** Com a barra de baixo na tela, o + é o dela. */
  protected readonly dock = inject(DockStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Selo "Locadora verificada" no "Aluguel da semana" (canvas de selos, 07/12). */
  protected readonly companyBadgeOn = injectAchievementsEnabled();
  private readonly sheet = viewChild.required(LedgerEntrySheet);
  protected readonly lateNotice = viewChild(DriverOverdueNotice);
  private readonly heroAction = viewChild<ElementRef<HTMLElement>>('heroAction');

  protected readonly next = inject(UiNext).on;
  protected readonly ownSpace = inOwnSpace(inject(SessionService));
  protected readonly ui = ui;
  protected readonly presets = DASHBOARD_PRESETS;
  protected readonly weekdayHead = WEEKDAY_HEAD;
  protected readonly chartHeight = WEEK_CHART_HEIGHT;
  protected readonly money = brl;
  protected readonly short = brlShort;

  /** A signal (not a memoised function): turns over at midnight with the screen open. */
  protected readonly today = this.clock.today;
  protected readonly todayLabel = computed(() => longDate(this.today()));

  protected readonly state = signal<LoadState>('loading');
  protected readonly context = signal<DriverFinanceContext>(NO_CONTEXT);
  private readonly recent = signal<LedgerItem[]>([]);
  private readonly dash = signal<DriverDashboardData>(toDashboard({}, '', ''));
  private readonly cal = signal<DriverCalendarData | null>(null);
  /** The month of the open day, when it is not the one the calendar shows. */
  private readonly dayCal = signal<DriverCalendarData | null>(null);
  private readonly dayFailed = signal(false);
  /** A later read failed: the screen stays, with a retry for that part. */
  protected readonly periodError = signal(false);
  protected readonly calendarError = signal(false);

  protected readonly preset = signal<DashboardPreset>('monthCurrent');
  protected readonly customFrom = signal(addDays(this.clock.today(), -13));
  protected readonly customTo = signal(this.clock.today());
  protected readonly calMonth = signal(monthStart(this.clock.today()));
  protected readonly selectedDay = signal<string | null>(null);
  /** Phones: the FAB shows once the hero's «Lançar» left the screen. */
  protected readonly fabVisible = signal(false);

  private readonly periodRequests = new Subject<{ from: string; to: string }>();
  private readonly calendarRequests = new Subject<string>();
  private readonly dayRequests = new Subject<string>();
  private readonly recentRequests = new Subject<string>();

  protected readonly range = computed(() =>
    presetRange(this.preset(), this.today(), { from: this.customFrom(), to: this.customTo() }),
  );

  private readonly input = computed<DashboardInput>(() => ({
    items: this.recent(),
    goals: this.dash().goals,
    rental: this.context().rental,
    today: this.today(),
  }));

  protected readonly greeting = computed(() => {
    const name = this.context().firstName;
    return name ? `Olá, ${name}` : 'Olá';
  });
  protected readonly hero = computed(() => heroModel(this.dash().today, this.dash().goals));
  protected readonly alerts = computed(() =>
    alertsModel(this.context().rental, this.context().licenseExpiry, this.today()),
  );
  protected readonly week = computed(() => weekModel(this.input()));
  /** Active rental, for the «Aluguel da semana» card (the real one from Meu aluguel). */
  protected readonly rentalId = computed(() => this.context().rental?.rentalId ?? null);
  protected readonly period = computed(() => periodModel(this.dash()));
  protected readonly calendar = computed(() =>
    calendarModel(this.cal(), this.calMonth(), this.today()),
  );
  protected readonly calendarLabel = computed(() => monthLabel(this.calMonth()));
  /** The month that holds the open day, from whichever read has it; `null` = not read yet. */
  private readonly daySource = computed(() => {
    const month = this.selectedDay()?.slice(0, 7);
    return [this.cal(), this.dayCal()].find((c) => c && c.month.slice(0, 7) === month) ?? null;
  });
  protected readonly day = computed(() => {
    const d = this.selectedDay();
    return d ? dayModel(this.daySource(), d, this.context().rental) : null;
  });
  protected readonly dayState = computed<LoadState>(() =>
    this.daySource() ? 'ready' : this.dayFailed() ? 'error' : 'loading',
  );
  protected readonly goalRows = computed(() => goalsModel(this.dash().goals));
  protected readonly car = computed(() => carModel(this.input()));
  /** The server's last odometer reading — the cost popup's "Último registro". */
  protected readonly lastOdometer = computed(() => this.dash().expenseStats.lastOdometerKm);

  /** What the new look draws; everything in it is read above, once. */
  protected readonly view = computed<DriverHomeView>(() => ({
    state: this.state(),
    today: this.today(),
    dash: this.dash(),
    context: this.context(),
    recent: this.recent(),
    preset: this.preset(),
    customFrom: this.customFrom(),
    customTo: this.customTo(),
    periodError: this.periodError(),
    calendar: this.cal(),
    calendarMonth: this.calMonth(),
    calendarError: this.calendarError(),
    selectedDay: this.selectedDay(),
  }));

  constructor() {
    offerDockAction('Lançar', () => this.state() === 'ready', () => this.openLaunch());
    latest(this.periodRequests, (r) => this.source.dashboard(r.from, r.to))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ value }) => {
        this.periodError.set(value === null);
        if (value) this.dash.set(value);
      });
    latest(this.calendarRequests, (month) => this.source.calendar(month))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ value }) => {
        this.calendarError.set(value === null);
        if (value) this.cal.set(value);
      });
    latest(this.dayRequests, (month) =>
      this.source.calendar(month).pipe(map((cal) => ({ ...cal, month: `${month}-01` }))),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ value }) => {
        this.dayFailed.set(value === null);
        if (value) this.dayCal.set(value);
      });
    latest(this.recentRequests, (today) =>
      this.source.list({ from: addDays(today, -RECENT_DAYS), to: today }),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ value }) => {
        if (value) this.recent.set(value);
      });

    this.loadAll();
    afterNextRender(() => this.watchHeroAction());

    // Midnight with the Dashboard open: "Hoje" moved, every part re-reads.
    let firstDay = true;
    effect(() => {
      this.today();
      if (firstDay) {
        firstDay = false;
        return;
      }
      untracked(() => this.refresh());
    });
  }

  /** First load (and «Tentar novamente»). Only the dashboard read can fail the screen. */
  loadAll(): void {
    this.state.set('loading');
    const today = this.today();
    const { from, to } = this.range();
    forkJoin({
      dash: this.source.dashboard(from, to),
      context: this.source.context().pipe(catchError(() => of(NO_CONTEXT))),
      recent: this.source
        .list({ from: addDays(today, -RECENT_DAYS), to: today })
        .pipe(catchError(() => of([] as LedgerItem[]))),
      cal: this.source.calendar(this.calMonth().slice(0, 7)).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ dash, context, recent, cal }) => {
          this.dash.set(dash);
          this.context.set(context);
          this.recent.set(recent);
          this.cal.set(cal);
          this.calendarError.set(cal === null);
          this.periodError.set(false);
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }

  /** After a save, a delete or a new day: every part re-reads; stale answers are dropped. */
  protected refresh(): void {
    if (this.state() !== 'ready') return;
    this.retryPeriod();
    this.retryCalendar();
    this.recentRequests.next(this.today());
    this.dayCal.set(null);
    this.readDay();
  }

  // ------------------------------------------------------------ period + calendar

  protected retryPeriod(): void {
    this.periodRequests.next(this.range());
  }

  protected retryCalendar(): void {
    this.calendarRequests.next(this.calMonth().slice(0, 7));
  }

  protected selectPreset(key: DashboardPreset): void {
    this.preset.set(key);
    this.retryPeriod();
  }

  protected onCustomFrom(event: Event): void {
    this.setCustom('from', (event.target as HTMLInputElement).value);
  }

  protected onCustomTo(event: Event): void {
    this.setCustom('to', (event.target as HTMLInputElement).value);
  }

  /** An emptied field keeps the last day: a period never goes out without one. */
  protected setCustom(end: 'from' | 'to', value: string): void {
    if (value) (end === 'from' ? this.customFrom : this.customTo).set(value);
    this.retryPeriod();
  }

  /** `YYYY-MM` from the shared calendar, which also names its month when it opens. */
  protected showMonth(month: string): void {
    const first = `${month}-01`;
    if (first === this.calMonth()) return;
    this.calMonth.set(first);
    this.retryCalendar();
  }

  protected calPrev(): void {
    this.calMonth.update((m) => addMonths(m, -1));
    this.retryCalendar();
  }

  protected calNext(): void {
    this.calMonth.update((m) => addMonths(m, 1));
    this.retryCalendar();
  }

  protected calToday(): void {
    const month = monthStart(this.today());
    if (month !== this.calMonth()) {
      this.calMonth.set(month);
      this.retryCalendar();
    }
    this.openDay(this.today());
  }

  protected openDay(date: string | null): void {
    if (!date) return;
    this.selectedDay.set(date);
    this.readDay();
  }

  protected retryDay(): void {
    this.readDay();
  }

  /** The open day is of a month no read has: a week that crosses months, or a failed calendar. */
  private readDay(): void {
    const day = this.selectedDay();
    if (!day || this.daySource()) return;
    this.dayFailed.set(false);
    this.dayRequests.next(day.slice(0, 7));
  }

  protected closeDay(): void {
    this.selectedDay.set(null);
  }

  // ------------------------------------------------------------ launch

  protected openLaunch(): void {
    this.sheet().openCreate('INCOME', true);
  }

  /**
   * A ledger row of the day opens the edit popup. The calendar item carries only id, label
   * and amount, so the full entry (rides, app, rentalId…) comes from the recent ledger or,
   * for an older day, from a read of that day.
   */
  protected editEvent(id: string | null): void {
    const date = this.selectedDay();
    if (!id || !date) return;
    const open = (item: LedgerItem | undefined) => {
      if (!item) return;
      this.selectedDay.set(null);
      this.sheet().openEdit(item);
    };
    const known = this.recent().find((i) => i.id === id);
    if (known) {
      open(known);
      return;
    }
    this.source
      .list({ from: date, to: date })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => open(items.find((i) => i.id === id)),
        error: () => this.calendarError.set(true),
      });
  }

  protected onSaved(): void {
    this.refresh();
  }

  protected onRemoved(): void {
    this.refresh();
  }

  private watchHeroAction(): void {
    const el = this.heroAction()?.nativeElement;
    if (!this.isBrowser || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      this.fabVisible.set(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    );
    observer.observe(el);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
