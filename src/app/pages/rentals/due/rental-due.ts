import { DestroyRef, type Signal, computed, inject, signal } from '@angular/core';
import {
  type Observable,
  type Subscription,
  catchError,
  finalize,
  forkJoin,
  map,
  of,
  share,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { EVERY_PAGE_SIZE, everyPage } from '../../../components/lists/every-page';
import { AccessService } from '../../../services/access.service';
import { ChargesDueService } from '../../../services/charges-due.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { UiNext } from '../../../services/ui-next.service';
import type { ChargeDue, ChargesDue, ChargesDueGroupKey } from '../../../types/charges-due.types';
import type { PagedResponse } from '../../../types/paged.types';
import type { RentalListItemDto, RentalResponseDto, RentalStatus } from '../../../types/rental.types';
import { dueNote, rentalsIn } from '../../../utils/charges-due';
import { RentalService } from '../rental.service';

/** The two tabs that a date makes, not the status of the rental. */
export type DueTab = 'DUE_TODAY' | 'UPCOMING';

const TABS: Record<
  DueTab,
  { readonly group: ChargesDueGroupKey; readonly address: string; readonly header: string; readonly none: string }
> = {
  DUE_TODAY: {
    group: 'dueToday',
    address: 'hoje',
    header: 'Vence hoje',
    none: 'Nenhum aluguel vence hoje.',
  },
  UPCOMING: {
    group: 'upcoming',
    address: '7dias',
    header: 'Próxima',
    none: 'Nenhum aluguel vence nos próximos 7 dias.',
  },
};
const PAGE_SIZE = 20;

export const isDueTab = (tab: string): tab is DueTab => Object.hasOwn(TABS, tab);

export interface DueFilters {
  readonly vehicleId: string;
  readonly driverId: string;
  readonly from: string;
  readonly to: string;
  readonly page: number;
}

/**
 * The rentals with something due, in Aluguéis (canvas "Avisos de vencimento", boards Lista*): the
 * count of the two tabs, their rows, and for any row which charge its WhatsApp button is about.
 *
 * `items`, `page`, `total`, `loading` and `error` are the same ones of `RentalService`, so the page
 * reads one or the other. Off (`enabled`) for who does not see charges: nothing is asked. Without
 * an answer the tabs have no number and the rows their plain WhatsApp; the rest of the page stays.
 *
 * Create it in an injection context. `overdue`: the tab Com atraso, of the page itself.
 */
export class RentalDue {
  private readonly charges = inject(ChargesDueService);
  private readonly rentals = inject(RentalService);
  private readonly access = inject(AccessService);
  private readonly next = inject(UiNext).on;

  readonly enabled = computed(() => this.next() && this.access.canSee('CHARGES'));
  readonly tab = signal<DueTab | null>(null);

  private readonly rows = signal<readonly RentalListItemDto[]>([]);
  private readonly at = signal(0);
  readonly items = computed(() => this.rows().slice(this.at() * PAGE_SIZE, (this.at() + 1) * PAGE_SIZE));
  readonly page = this.at.asReadonly();
  readonly size = signal(PAGE_SIZE).asReadonly();
  readonly total = computed(() => this.rows().length);
  private readonly busy = signal(false);
  readonly loading = this.busy.asReadonly();
  private readonly failure = signal<string | null>(null);
  readonly error = this.failure.asReadonly();

  private readonly due = signal<ChargesDue | null>(null);
  private reading: Observable<ChargesDue> | null = null;
  private background: Subscription | null = null;
  private shown: DueTab | null = null;

  private readonly byRental = computed(() => {
    const due = this.due();
    const index = (key: ChargesDueGroupKey) => {
      const map = new Map<string, ChargeDue[]>();
      for (const charge of due?.[key].items ?? []) {
        map.set(charge.rentalId, [...(map.get(charge.rentalId) ?? []), charge]);
      }
      return map;
    };
    return { overdue: index('overdue'), dueToday: index('dueToday'), upcoming: index('upcoming') };
  });

  constructor(private readonly overdue: Signal<boolean>) {
    inject(DestroyRef).onDestroy(() => this.background?.unsubscribe());
  }

  // --------------------------------------------------------------- the address

  /** `vencem=hoje`; '' out of the two tabs. */
  address(): string {
    const tab = this.tab();
    return tab ? TABS[tab].address : '';
  }

  /** Who does not see charges stays in Todos, whatever the link says. */
  readAddress(value: string | null): void {
    const found = (Object.keys(TABS) as DueTab[]).find((tab) => TABS[tab].address === value);
    this.tab.set((this.enabled() && found) || null);
  }

  // ----------------------------------------------------------------- the reads

  /** The counts and the charge of each row, behind the page: a failure only leaves them out. */
  refresh(): void {
    if (!this.enabled()) return;
    this.background?.unsubscribe();
    this.background = this.read().subscribe({ error: () => this.due.set(null) });
  }

  /** The rows of the tab, whole company; the page cuts them. */
  list({ page, ...filters }: DueFilters): Observable<PagedResponse<RentalListItemDto>> {
    const tab = this.tab();
    if (tab !== this.shown) this.rows.set([]);
    this.shown = tab;
    this.busy.set(true);
    this.failure.set(null);
    return forkJoin([this.read(), this.open('ACTIVE', filters), this.open('RESERVED', filters)]).pipe(
      switchMap(([due, active, reserved]) =>
        this.rowsOf(
          tab ? due[TABS[tab].group].items : [],
          [...(active.content ?? []), ...(reserved.content ?? [])],
          filters,
        ),
      ),
      map((rows) => {
        this.rows.set(rows);
        this.at.set(page);
        return { content: [...this.items()], page, size: PAGE_SIZE, total: rows.length };
      }),
      catchError((error: unknown) => {
        this.failure.set('Não foi possível carregar os aluguéis.');
        return throwError(() => error);
      }),
      finalize(() => this.busy.set(false)),
    );
  }

  private read(): Observable<ChargesDue> {
    this.reading ??= this.charges.read().pipe(
      tap((due) => this.due.set(due)),
      finalize(() => (this.reading = null)),
      share(),
    );
    return this.reading;
  }

  private open(status: RentalStatus, { vehicleId, driverId }: Omit<DueFilters, 'page'>) {
    return everyPage((page) =>
      this.rentals.list(
        {
          status,
          vehicleId: vehicleId || undefined,
          driverId: driverId || undefined,
          page,
          size: EVERY_PAGE_SIZE,
        },
        { apart: true },
      ),
    );
  }

  /**
   * One row per rental, in the order of the due dates. Only one that already ended is read alone, and
   * if that fails its row says what the charge says.
   */
  private rowsOf(
    charges: readonly ChargeDue[],
    open: readonly RentalListItemDto[],
    { vehicleId, driverId, from, to }: Omit<DueFilters, 'page'>,
  ): Observable<readonly RentalListItemDto[]> {
    const first = new Map<string, ChargeDue>();
    for (const charge of charges) {
      if (vehicleId && charge.vehicleId !== vehicleId) continue;
      if (driverId && charge.driverId !== driverId) continue;
      if (!first.has(charge.rentalId)) first.set(charge.rentalId, charge);
    }
    if (first.size === 0) return of([]);
    const known = new Map(open.map((rental) => [rental.id, rental]));
    return forkJoin(
      [...first.values()].map((charge) => {
        const rental = known.get(charge.rentalId);
        return rental
          ? of(rental)
          : this.rentals
              .getById(charge.rentalId, ownedErrors())
              .pipe(
                map((read) => rowFrom(read, charge)),
                catchError(() => of(rowOfCharge(charge))),
              );
      }),
    ).pipe(
      map((rows) =>
        // One without its dates stays: what is due is not hidden for what could not be read.
        rows.filter((r) => !r.startDate || ((!to || r.startDate <= to) && (!from || r.endDate >= from))),
      ),
    );
  }

  // ---------------------------------------------------------------- what a row says

  count(tab: DueTab): number | null {
    const due = this.due();
    return due && rentalsIn(due[TABS[tab].group]);
  }

  /** In the place of "Total": what is due, not the whole rental. */
  readonly amountHeader = computed(() => {
    const tab = this.tab();
    return tab && TABS[tab].header;
  });

  readonly noneText = computed(() => {
    const tab = this.tab();
    return tab && TABS[tab].none;
  });

  cents(rental: RentalListItemDto): number {
    return this.ofTab(rental.id).reduce((sum, charge) => sum + charge.owedCents, 0);
  }

  /**
   * In the place of the period: when it is due. In Com atraso only what was not generated says
   * something, for that one is not late. `null` = the row as it is.
   */
  note(rental: RentalListItemDto): string | null {
    const today = this.due()?.today;
    if (!today) return null;
    if (this.tab()) {
      const charges = this.ofTab(rental.id);
      if (charges.length === 0) return null;
      const note = dueNote(charges[0], today);
      return charges.length === 1 ? note : `${note}, ${charges.length} cobranças`;
    }
    const late = this.overdue() ? (this.byRental().overdue.get(rental.id) ?? []) : [];
    return late.length > 0 && late.every((c) => c.status === 'FAILED') ? dueNote(late[0], today) : null;
  }

  /**
   * The charge that "Cobrar no WhatsApp" is about: the one of the tab, or else the oldest one open.
   * `null` = nothing to charge (or not known): the button opens the empty conversation.
   */
  chargeOf(rental: RentalListItemDto): ChargeDue | null {
    const { overdue, dueToday, upcoming } = this.byRental();
    const all = [overdue, dueToday, upcoming].flatMap((group) => group.get(rental.id) ?? []);
    return (
      [...this.ofTab(rental.id), ...all].find((c) => c.status !== 'FAILED' && c.hasWhatsapp) ?? null
    );
  }

  /** What else is open in the same rental, late or up to the last of the next days. */
  othersOf(charge: ChargeDue): readonly ChargeDue[] {
    const { overdue, dueToday, upcoming } = this.byRental();
    return [overdue, dueToday, upcoming]
      .flatMap((group) => group.get(charge.rentalId) ?? [])
      .filter((c) => c.status !== 'FAILED' && c.chargeId !== charge.chargeId);
  }

  readonly until = computed(() => this.due()?.upcomingUntil ?? null);

  private ofTab(rentalId: string): readonly ChargeDue[] {
    const tab = this.tab();
    return (tab && this.byRental()[TABS[tab].group].get(rentalId)) || [];
  }
}

/** The page of a rental does not say the car nor the driver: the charge does. */
function rowFrom(rental: RentalResponseDto, charge: ChargeDue): RentalListItemDto {
  return {
    id: rental.id,
    vehicleId: rental.vehicleId,
    driverId: rental.driverId,
    startDate: rental.startDate,
    endDate: rental.endDate,
    totalAmount: rental.totalAmount,
    caucaoAmount: rental.caucaoAmount,
    status: rental.status,
    billingFrequency: rental.billingFrequency,
    automaticCharge: rental.automaticCharge,
    vehiclePlate: charge.vehiclePlate,
    vehicleBrand: charge.vehicleBrand,
    vehicleModel: charge.vehicleModel,
    driverName: charge.driverName,
  };
}

/** The rental was not read: no dates, no situation and no caução, only what the charge knows. */
function rowOfCharge(charge: ChargeDue): RentalListItemDto {
  const known = {
    id: charge.rentalId,
    vehicleId: charge.vehicleId,
    driverId: charge.driverId,
    startDate: '',
    endDate: '',
    totalAmount: 0,
    caucaoAmount: 0,
    vehiclePlate: charge.vehiclePlate,
    vehicleBrand: charge.vehicleBrand,
    vehicleModel: charge.vehicleModel,
    driverName: charge.driverName,
  };
  // `status` and `billingFrequency` are missing on purpose: the row of the list leaves their place empty.
  return known as typeof known & RentalListItemDto;
}
