import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { EMPTY, Observable, catchError, expand, map, of, reduce, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { isOpenChargeStatus } from '../../utils/rental-charges';
import { DriverProfileService } from '../../services/driver-profile.service';
import { ownedErrors } from '../../services/http-errors.context';
import { RentalChargeDto } from '../../types/rental.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { RIDE_APPS, addDays, daysBetween } from './driver-finance.calc';
import {
  CalendarItemType,
  DriverCalendarData,
  DriverDashboardData,
  DriverEfficiency,
  DriverFinanceContext,
  DriverGoals,
  DriverGoalsState,
  DriverRentalContext,
  GoalProgress,
  LedgerFilter,
  LedgerHistory,
  LedgerItem,
  LedgerItemRequest,
  LedgerType,
  RideApp,
} from './driver-finance.types';
import { formatVehicleLabel } from '../../utils/display-format';

/** "Today" of the finance screens, in the business time zone. The demo pins it. */
export const DRIVER_FINANCE_TODAY = new InjectionToken<() => string>('DRIVER_FINANCE_TODAY', {
  providedIn: 'root',
  factory: () => () => todayInBusinessTz(),
});

/** Where the Dashboard's links point. The demo maps them to `/dev/driver/*`. */
export const DRIVER_FINANCE_LINKS = new InjectionToken<{
  goals: string;
  earnings: string;
}>('DRIVER_FINANCE_LINKS', {
  providedIn: 'root',
  factory: () => ({ goals: '/meu-painel/metas', earnings: '/meu-painel/ganhos' }),
});

/**
 * The one port the four finance screens read and write through. Production uses
 * `HttpDriverFinanceSource`; the `/dev/driver` demo swaps in an in-memory one with the
 * prototype's data and a state switch (normal / carregando / vazio / erro).
 *
 * The port speaks the DOMAIN (`type`, `amount`, `date`); the HTTP adapter below is the one
 * place that knows the wire (`kind`, `amountCents`, `occurredOn`, `dailyGoalCents`).
 */
@Injectable({ providedIn: 'root', useFactory: () => inject(HttpDriverFinanceSource) })
export abstract class DriverFinanceSource {
  abstract list(filter: LedgerFilter, context?: HttpContext): Observable<LedgerItem[]>;
  /** `true` when the driver has at least one entry of `type`, at any date. */
  abstract hasAny(type: LedgerType, context?: HttpContext): Observable<boolean>;
  abstract create(request: LedgerItemRequest): Observable<LedgerItem>;
  abstract update(id: string, request: LedgerItemRequest): Observable<LedgerItem>;
  abstract remove(id: string): Observable<void>;
  /** The goal (null = never configured) and the server's progress against it. */
  abstract goals(context?: HttpContext): Observable<DriverGoalsState>;
  abstract saveGoals(goals: DriverGoals): Observable<DriverGoalsState>;
  /** The server's aggregates of `from..to` (plus today, goals and the weekdays). */
  abstract dashboard(from: string, to: string, context?: HttpContext): Observable<DriverDashboardData>;
  /** `month` = `YYYY-MM`. */
  abstract calendar(month: string): Observable<DriverCalendarData>;
  abstract context(errors?: HttpContext): Observable<DriverFinanceContext>;
}

const LEDGER = `${environment.apiUrl}/driver/ledger`;
const GOALS = `${environment.apiUrl}/driver/goals`;
const DASHBOARD = `${environment.apiUrl}/driver/dashboard`;
const CALENDAR = `${environment.apiUrl}/driver/calendar`;
const RENTALS = `${environment.apiUrl}/rentals`;

/** The server's ceiling for one page of the ledger (`MAX_PAGE_SIZE`). */
export const LEDGER_PAGE_SIZE = 100;
/** 50 × 100 entries: more than a year of a busy driver; beyond it something is wrong. */
const MAX_PAGES = 50;

/**
 * Another page exists when the last one came full and the total (if sent) is not reached.
 * "Full" is measured against the `size` the SERVER says it used (it may cap below what was
 * asked), so a lower ceiling on its side still pages instead of stopping at page one.
 */
export function hasNextPage(
  index: number,
  received: number,
  total: number | null,
  pageSize: number = LEDGER_PAGE_SIZE,
): boolean {
  if (index + 1 >= MAX_PAGES || received === 0 || received < pageSize) return false;
  return total === null || (index + 1) * pageSize < total;
}

@Injectable({ providedIn: 'root' })
export class HttpDriverFinanceSource extends DriverFinanceSource {
  private readonly http = inject(HttpClient);
  private readonly profile = inject(DriverProfileService);
  private readonly today = inject(DRIVER_FINANCE_TODAY);

  /**
   * Every entry of the window, page after page: the server caps a page at
   * `LEDGER_PAGE_SIZE` and lists newest first, so one page would silently drop the oldest
   * days of a long period. Stops at the last page (or `MAX_PAGES`, a guard-rail).
   */
  list(filter: LedgerFilter, context?: HttpContext): Observable<LedgerItem[]> {
    const page = (index: number) =>
      this.http
        .get<unknown>(LEDGER, { params: ledgerParams(filter, index, LEDGER_PAGE_SIZE), context })
        .pipe(map((res) => ({ index, ...toPage(res) })));
    return page(0).pipe(
      expand((p) =>
        hasNextPage(p.index, p.received, p.total, p.size) ? page(p.index + 1) : EMPTY,
      ),
      // An entry saved between two page reads shifts the OFFSET: the same id can come twice.
      reduce((all, p) => {
        for (const item of p.items) all.set(item.id, item);
        return all;
      }, new Map<string, LedgerItem>()),
      map((all) => [...all.values()]),
    );
  }

  hasAny(type: LedgerType, context?: HttpContext): Observable<boolean> {
    return this.http
      .get<unknown>(LEDGER, { params: ledgerParams({ type }, 0, 1), context })
      .pipe(map((res) => toPage(res).items.length > 0));
  }

  create(request: LedgerItemRequest): Observable<LedgerItem> {
    return this.http
      .post<unknown>(LEDGER, toWire(request), { context: ownedErrors() })
      .pipe(map(itemOrFail));
  }

  update(id: string, request: LedgerItemRequest): Observable<LedgerItem> {
    return this.http
      .put<unknown>(`${LEDGER}/${encodeURIComponent(id)}`, toWire(request), { context: ownedErrors() })
      .pipe(map(itemOrFail));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${LEDGER}/${encodeURIComponent(id)}`, { context: ownedErrors() });
  }

  goals(context?: HttpContext): Observable<DriverGoalsState> {
    return this.http.get<unknown>(GOALS, { context }).pipe(map(toGoalsState));
  }

  saveGoals(goals: DriverGoals): Observable<DriverGoalsState> {
    const body = { dailyGoalCents: goals.dailyGoal, workDaysPerWeek: goals.workDaysPerWeek };
    return this.http
      .put<unknown>(GOALS, body, { context: ownedErrors() })
      .pipe(map(toGoalsState));
  }

  dashboard(from: string, to: string, context?: HttpContext): Observable<DriverDashboardData> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http
      .get<unknown>(DASHBOARD, { params, context })
      .pipe(map((res) => toDashboard(res, from, to)));
  }

  calendar(month: string): Observable<DriverCalendarData> {
    const params = new HttpParams().set('month', month);
    return this.http.get<unknown>(CALENDAR, { params }).pipe(map((res) => toCalendar(res, month)));
  }

  /**
   * Profile (name, CNH, active rental) + the rental's charges. A failure of the charges
   * read never breaks the dashboard: the rental card just has no "próxima cobrança".
   */
  context(errors?: HttpContext): Observable<DriverFinanceContext> {
    return this.profile.get(errors).pipe(
      switchMap((profile) => {
        const base: DriverFinanceContext = {
          firstName: profile.name ? profile.name.trim().split(/\s+/)[0] : null,
          licenseExpiry: profile.licenseExpiry,
          rental: null,
        };
        const rental = profile.activeRental;
        if (!rental) return of(base);
        const label = formatVehicleLabel(rental.brand, rental.model) || 'Seu carro';
        return this.http
          .get<RentalChargeDto[] | { content?: RentalChargeDto[] }>(
            `${RENTALS}/${encodeURIComponent(rental.rentalId)}/charges`,
            { context: errors },
          )
          .pipe(
            map((res) => (Array.isArray(res) ? res : (res?.content ?? []))),
            catchError(() => of([] as RentalChargeDto[])),
            map((charges) => ({
              ...base,
              rental: withRentalId(
                toRentalContext(label, rental.plate, charges, this.today(), rental.startDate),
                rental.rentalId,
              ),
            })),
          );
      }),
    );
  }
}

// ---------------------------------------------------------------- ledger: domain ⇄ wire

/** Query of `GET /v1/driver/ledger`: the domain `type` travels as `kind`. */
export function ledgerParams(filter: LedgerFilter, page: number, size: number): HttpParams {
  let params = new HttpParams().set('page', String(page)).set('size', String(size));
  if (filter.from) params = params.set('from', filter.from);
  if (filter.to) params = params.set('to', filter.to);
  if (filter.type) params = params.set('kind', filter.type);
  if (filter.category) params = params.set('category', filter.category);
  return params;
}

/**
 * Body of `POST` / `PUT /v1/driver/ledger` (`DriverLedgerEntryRequestDto`). The PUT
 * replaces the whole entry, so every field the entry has is sent. Ride fields go ONLY with
 * an INCOME and the odometer ONLY with an EXPENSE: the server answers 400 to a field of the
 * other kind, so they are left out of the body rather than sent as null.
 */
export function toWire(request: LedgerItemRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    kind: request.type,
    category: request.category,
    amountCents: request.amount,
    occurredOn: request.date,
    description: request.notes,
    rentalId: request.rentalId,
  };
  if (request.type === 'INCOME') {
    body['app'] = request.app;
    body['rides'] = request.rides;
    body['hours'] = request.hours;
    body['km'] = request.km;
  } else {
    body['odometerKm'] = request.odometerKm;
  }
  return body;
}

const isRideApp = (v: unknown): v is RideApp => (RIDE_APPS as readonly unknown[]).includes(v);

/** One entry of the server (`DriverLedgerEntryResponseDto`) in the domain shape. */
export function toItem(raw: unknown): LedgerItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = r['id'];
  const type = r['kind'] as LedgerType | undefined;
  const amount = cents(r['amountCents']);
  const date = String(r['occurredOn'] ?? '');
  if (id === undefined || id === null || (type !== 'INCOME' && type !== 'EXPENSE')) return null;
  if (!Number.isFinite(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const num = (key: string): number | null => {
    const v = r[key];
    return v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
      ? null
      : Number(v);
  };
  return {
    id: String(id),
    date,
    type,
    // Kept exactly as sent: a category without a chip survives an edit.
    category: String(r['category'] ?? (type === 'INCOME' ? 'RIDES' : 'OTHER_EXPENSE')),
    amount: Math.round(amount),
    app: isRideApp(r['app']) ? r['app'] : null,
    rides: num('rides'),
    hours: num('hours'),
    km: num('km'),
    odometerKm: num('odometerKm'),
    notes: (r['description'] ?? r['notes'] ?? null) as string | null,
    rentalId: r['rentalId'] === null || r['rentalId'] === undefined ? null : String(r['rentalId']),
  };
}

function toPage(res: unknown): {
  items: LedgerItem[];
  received: number;
  total: number | null;
  size: number;
} {
  const raw = Array.isArray(res) ? res : ((res as { content?: unknown[] } | null)?.content ?? []);
  const meta = Array.isArray(res) ? {} : ((res ?? {}) as { total?: unknown; size?: unknown });
  const total = Number(meta.total);
  const size = Number(meta.size);
  return {
    items: raw.map(toItem).filter((x): x is LedgerItem => x !== null),
    received: Array.isArray(res) ? 0 : raw.length,
    total: Number.isFinite(total) ? total : null,
    size: Number.isFinite(size) && size > 0 ? size : LEDGER_PAGE_SIZE,
  };
}

function itemOrFail(raw: unknown): LedgerItem {
  const item = toItem(raw);
  if (!item) throw new Error('Resposta inválida do servidor ao salvar o lançamento.');
  return item;
}

// ---------------------------------------------------------------- aggregates

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const int = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
/**
 * Money. An amount the server did not send is `NaN`, never zero: every sum with it stays unknown
 * and `brl` writes a dash, so the screen cannot say "R$ 0,00" about something nobody told it.
 */
const cents = (v: unknown): number =>
  v === null || v === undefined || v === '' ? Number.NaN : Number(v);
const opt = (v: unknown): number | null =>
  v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

function toProgress(raw: unknown): GoalProgress {
  const r = obj(raw);
  return {
    from: str(r['from']),
    to: str(r['to']),
    incomeCents: cents(r['incomeCents']),
    goalCents: cents(r['goalCents']),
    percent: int(r['percent']),
    reached: r['reached'] === true,
  };
}

/** `DriverGoalsResponseDto`. `configured: false` (or a zero goal) is "never defined". */
export function toGoalsState(raw: unknown): DriverGoalsState {
  const r = obj(raw);
  const daily = int(r['dailyGoalCents']);
  const configured = r['configured'] !== false && daily > 0;
  return {
    goal: configured
      ? { dailyGoal: daily, workDaysPerWeek: int(r['workDaysPerWeek']) || 6 }
      : null,
    today: toProgress(r['today']),
    week: toProgress(r['week']),
    month: toProgress(r['month']),
    weekDays: arr(r['weekDays'])
      .map((d) => {
        const x = obj(d);
        return {
          date: str(x['date']),
          incomeCents: cents(x['incomeCents']),
          goalCents: cents(x['goalCents']),
          reached: x['reached'] === true,
        };
      })
      // Without its amount the day is read from the ledger, as when the server sends no week.
      .filter((d) => Number.isFinite(d.incomeCents)),
    lastWeeks: arr(r['lastWeeks']).map(toProgress),
  };
}

function toEfficiency(raw: unknown): DriverEfficiency {
  const r = obj(raw);
  return {
    rides: int(r['rides']),
    hours: int(r['hours']),
    km: int(r['km']),
    avgPerRideCents: opt(r['avgPerRideCents']),
    perHourCents: opt(r['perHourCents']),
    perKmCents: opt(r['perKmCents']),
    profitPerKmCents: opt(r['profitPerKmCents']),
  };
}

/** `DriverDashboardResponseDto`, the fields the finance screens read. */
export function toDashboard(raw: unknown, from: string, to: string): DriverDashboardData {
  const r = obj(raw);
  const totals = obj(r['totals']);
  const today = obj(r['today']);
  const breakdown = obj(r['breakdown']);
  const weekdays = obj(r['weekdays']);
  const stats = obj(r['expenseStats']);
  const history = toHistory(r['history']);
  const start = str(r['from'], from);
  const end = str(r['to'], to);
  const day = toDayResult(today, r['breakEven']);
  const own = toPeriodResult(breakdown, r['efficiency'], day.carCents, onlyDay(str(today['date']), start, end));
  return {
    from: start,
    to: end,
    totals: {
      incomeCents: cents(totals['incomeCents']),
      expenseCents: cents(totals['expenseCents']),
      netCents: cents(totals['netCents']),
      entryCount: int(totals['entryCount']),
    },
    expenseByCategory: arr(r['expenseByCategory']).map((c) => {
      const x = obj(c);
      return { category: str(x['category']), totalCents: cents(x['totalCents']), entryCount: int(x['entryCount']) };
    }),
    today: {
      date: str(today['date']),
      incomeCents: cents(today['incomeCents']),
      expenseCents: cents(today['expenseCents']),
      rentAccruedCents: cents(today['rentAccruedCents']),
      ...day,
      rides: int(today['rides']),
      hours: int(today['hours']),
      km: int(today['km']),
      avgPerRideCents: opt(today['avgPerRideCents']),
    },
    goals: r['goals'] ? toGoalsState(r['goals']) : null,
    efficiency: own.efficiency,
    previousEfficiency:
      r['previousEfficiency'] && !hidesPrevious(history, start, end)
        ? toEfficiency(r['previousEfficiency'])
        : null,
    breakdown: own.breakdown,
    incomeByApp: arr(r['incomeByApp']).map((a) => {
      const x = obj(a);
      return {
        app: isRideApp(x['app']) ? x['app'] : null,
        totalCents: cents(x['totalCents']),
        rides: int(x['rides']),
        entryCount: int(x['entryCount']),
        avgPerRideCents: opt(x['avgPerRideCents']),
      };
    }),
    weekdays: {
      days: arr(weekdays['days']).map((d) => {
        const x = obj(d);
        return { isoDay: int(x['isoDay']), avgIncomeCents: cents(x['avgIncomeCents']), workedDays: int(x['workedDays']) };
      }),
      bestIsoDay: opt(weekdays['bestIsoDay']),
      avgPerWorkedDayCents: cents(weekdays['avgPerWorkedDayCents']),
    },
    expenseStats: {
      lastOdometerKm: opt(stats['lastOdometerKm']),
      odometerSpanKm: opt(stats['odometerSpanKm']),
      costPerKmCents: opt(stats['costPerKmCents']),
    },
    history,
  };
}

/**
 * The server's `profitCents` leaves the own car out; `breakEven` brings its share of the day with the
 * amounts of the same day, so what is left is told from there.
 */
function toDayResult(today: Raw, breakEven: unknown): { carCents: number; profitCents: number } {
  const b = obj(breakEven);
  const carCents = int(b['carCents']);
  if (carCents <= 0) return { carCents: 0, profitCents: cents(today['profitCents']) };
  return {
    carCents,
    profitCents: cents(b['earnedCents']) - cents(b['costsCents']) - cents(b['rentCents']) - carCents,
  };
}

/** No entry is of a day to come: a period that starts today has only today in it. */
const onlyDay = (today: string, from: string, to: string): boolean =>
  !!today && from === today && to >= today;

/** The own car is out of the period of today, as it is out of the day; longer ones say it is not in. */
function toPeriodResult(b: Raw, rates: unknown, carCents: number, isToday: boolean) {
  const car = isToday ? carCents : 0;
  const leftCents = cents(b['leftCents']) - car;
  const efficiency = toEfficiency(rates);
  if (car && efficiency.km > 0) efficiency.profitPerKmCents = Math.round(leftCents / efficiency.km);
  return {
    efficiency,
    breakdown: {
      incomeCents: cents(b['incomeCents']),
      expenseCents: cents(b['expenseCents']),
      rentAccruedCents: cents(b['rentAccruedCents']),
      carCents: car,
      carLeftOut: carCents > 0 && !isToday,
      leftCents,
    },
  };
}

/** The period before (same length) has entries that he does not see: comparing with it would be wrong. */
function hidesPrevious(history: LedgerHistory | null, from: string, to: string): boolean {
  if (!history?.hasOlder || !history.visibleFrom || !from || !to) return false;
  return addDays(from, -(daysBetween(from, to) + 1)) < history.visibleFrom;
}

function toHistory(raw: unknown): LedgerHistory | null {
  const { limited, visibleFrom, hasOlder } = obj(raw);
  if (typeof limited !== 'boolean') return null;
  return { limited, visibleFrom: str(visibleFrom) || null, hasOlder: hasOlder === true };
}

const CALENDAR_TYPES = new Set<CalendarItemType>([
  'LEDGER_INCOME',
  'LEDGER_EXPENSE',
  'CHARGE_PAID',
  'CHARGE_DUE',
  'FINE_DUE',
]);

/** `DriverCalendarResponseDto`. An item of an unknown type is dropped, not guessed. */
export function toCalendar(raw: unknown, month: string): DriverCalendarData {
  const r = obj(raw);
  const totals = obj(r['totals']);
  return {
    month: str(r['month'], `${month}-01`),
    history: toHistory(r['history']),
    totals: {
      incomeCents: cents(totals['incomeCents']),
      outflowCents: cents(totals['outflowCents']),
      dueCents: cents(totals['dueCents']),
      balanceCents: cents(totals['balanceCents']),
    },
    truncated: r['truncated'] === true,
    days: arr(r['days']).map((d) => {
      const x = obj(d);
      return {
        date: str(x['date']),
        incomeCents: cents(x['incomeCents']),
        outflowCents: cents(x['outflowCents']),
        dueCents: cents(x['dueCents']),
        items: arr(x['items'])
          .map((i) => {
            const y = obj(i);
            return {
              id: String(y['id'] ?? ''),
              type: str(y['type']) as CalendarItemType,
              label: str(y['label']),
              amountCents: cents(y['amountCents']),
              status: typeof y['status'] === 'string' ? (y['status'] as string) : null,
            };
          })
          .filter((i) => CALENDAR_TYPES.has(i.type)),
      };
    }),
  };
}

// ---------------------------------------------------------------- rental

/** Settled charges: PAID, and DISPUTED (the money already left — the server's rule too). */
const PAID = new Set(['PAID', 'DISPUTED']);
// FEAT-0573 — parcela de acordo substitui aluguel renegociado: conta como aluguel.
const RENT_KINDS = new Set(['RENTAL_PERIOD', 'RENTAL_TOTAL', 'AGREEMENT']);

/** Valor da cobrança antes do desconto (o servidor manda `originalAmountCents` ou `discountCents`). */
function fullAmount(c: RentalChargeDto): number {
  if (c.originalAmountCents != null && c.originalAmountCents > 0) return c.originalAmountCents;
  return c.amount + (c.discountCents ?? 0);
}

/** Tags the rental context with the rental's id (the dashboard's weekly-rent card needs it). */
function withRentalId(
  context: DriverRentalContext | null,
  rentalId: string,
): DriverRentalContext | null {
  return context ? { ...context, rentalId } : null;
}

/**
 * The period length is inferred from two consecutive rent charges (7 when there is only
 * one): `activeRental` in the profile does not carry the billing frequency.
 */
export function toRentalContext(
  vehicleLabel: string,
  plate: string | null,
  charges: readonly RentalChargeDto[],
  today: string,
  startDate: string | null = null,
): DriverRentalContext | null {
  // FEAT-0573 — RENEGOTIATED saiu de cobrança (entrou num acordo): não é devida, nunca é
  // "próximo aluguel". Parcelas de acordo e parcelas de período SÃO devidas, cada uma pelo
  // próprio valor e vencimento.
  const rent = charges
    .filter(
      (c) =>
        RENT_KINDS.has(c.kind) && c.dueDate && c.status !== 'CANCELED' && c.status !== 'RENEGOTIATED',
    )
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const next = rent.find((c) => isOpenChargeStatus(c.status) && c.dueDate! >= today) ?? null;
  // Duração e valor do período saem SÓ das cobranças inteiras do aluguel (1 de 1): parcela de
  // acordo ou de período dividido tem outro intervalo e outro valor.
  const whole = rent.filter((c) => c.kind !== 'AGREEMENT' && (c.instalmentCount ?? 1) === 1);
  const wholeNext = whole.find((c) => isOpenChargeStatus(c.status) && c.dueDate! >= today) ?? null;
  const reference = wholeNext ?? whole[whole.length - 1] ?? null;
  let periodDays = 7;
  if (whole.length >= 2) {
    const gap = daysBetween(whole[whole.length - 2].dueDate!, whole[whole.length - 1].dueDate!);
    if (gap > 0) periodDays = gap;
  }
  return {
    vehicleLabel,
    plate,
    // O valor do período é o cheio: a 1ª semana com desconto não é o preço do aluguel.
    periodAmount: reference ? fullAmount(reference) : next?.amount ?? 0,
    periodDays,
    startDate,
    nextCharge: next ? { amount: next.amount, dueDate: next.dueDate! } : null,
    charges: rent
      .filter((c) => c.dueDate! >= addDays(today, -400))
      .map((c) => ({ amount: c.amount, dueDate: c.dueDate!, paid: PAID.has(c.status) })),
  };
}
