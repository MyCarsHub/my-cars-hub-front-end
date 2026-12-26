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
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { MonthGroup } from '../../../components/core/month-group/month-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { everyDriver } from '../../../components/lists/every-record';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { AccessService } from '../../../services/access.service';
import { ROUTE_ACCESS } from '../../../services/route-access';
import { isNoAccess } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { FinesService } from '../../../services/fines.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import type { FineListItem } from '../../../types/fine.types';
import type { GerenciaFinesChunk } from '../../../types/gerencia-summary.types';
import { brlFromCents } from '../../../utils/fine-display';
import { todayIso } from '../../fines/fine-row';
import { fineDriverId } from '../../fines/responsibility/fine-responsibility';
import { FineLookupInvite } from '../../fines/lookup/fine-lookup-invite';
import { VehicleFineLookupCard } from '../../fines/lookup/vehicle-fine-lookup-card';
import {
  VEHICLE_FINES_FILTERS,
  VehicleFinesCounts,
  VehicleFinesFilter,
  filterOptions,
  finesByMonth,
} from './vehicle-fines.model';

/** O que cabe numa leitura; acima disso a lista completa (com busca e filtros) é a de Multas. */
export const VEHICLE_FINES_PAGE = 100;

/**
 * Multas do carro (prancha VdMultas, 19/12): o cartão da busca com o preço (a busca só roda
 * depois da confirmação da folha dele), os dois números, os chips e a lista por mês. Cada
 * linha abre /multas/:id, onde moram recurso e cobrança. Os números vêm do servidor: a tela
 * só formata, nunca soma.
 */
@Component({
  selector: 'app-vehicle-fines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AlertBanner,
    ListRow,
    ListChevron,
    MonthGroup,
    StatusChip,
    FilterChipGroup,
    KpiCard,
    VehicleFineLookupCard,
    FineLookupInvite,
  ],
  host: { class: 'flex flex-col gap-4 min-w-0' },
  template: `
    <app-vehicle-fine-lookup-card
      [vehicleId]="vehicleId()"
      [plate]="plate()"
      (searched)="reload()"
    />
    <app-fine-lookup-invite text="A busca automática está desligada" />

    @if (!denied()) {
      <div class="grid gap-2" [class.grid-cols-2]="!openDenied()" data-fines-money>
        @if (!openDenied()) {
          <div
            app-kpi-card
            data-kpi="open"
            label="Em aberto"
            placeholder="skeleton"
            [value]="openAmount()"
            [detail]="openDetail()"
          ></div>
        }
        <div
          app-kpi-card
          data-kpi="paid"
          label="Pagas"
          placeholder="skeleton"
          [value]="paidValue()"
          detail="multas pagas"
        ></div>
      </div>

      <app-filter-chip-group
        ariaLabel="Filtrar multas"
        [scrollable]="true"
        [options]="options()"
        [value]="filter()"
        (selectionChange)="select($event)"
      />
    }

    @if (denied()) {
      <p class="py-10 text-center text-base text-fg-muted" data-fines-denied>
        Seu acesso não mostra as multas.
      </p>
    } @else if (error(); as message) {
      <app-alert-banner variant="error" data-fines-error>
        {{ message }}
        <button
          type="button"
          (click)="reload()"
          class="ml-2 min-h-11 underline font-semibold cursor-pointer"
        >
          Tentar novamente
        </button>
      </app-alert-banner>
    } @else if (months(); as list) {
      @for (m of list; track m.month) {
        <app-month-group [month]="m.month" [note]="m.note">
          @for (r of m.items; track r.fine.id) {
            <a
              appListRow
              [routerLink]="['/multas', r.fine.id]"
              [attr.data-fine]="r.fine.id"
              [attr.aria-label]="r.ariaLabel"
            >
              <span class="t">
                <b>{{ r.fine.description }}</b>
                <small>{{ r.meta }}</small>
              </span>
              <span class="flex flex-none flex-col items-end gap-1.5">
                <span class="text-base font-semibold tabular-nums">{{ r.amount }}</span>
                <app-status-chip size="sm" [tone]="r.status.tone">{{
                  r.status.label
                }}</app-status-chip>
              </span>
              <app-list-chevron />
            </a>
          }
        </app-month-group>
      } @empty {
        <p class="py-10 text-center text-base text-fg-muted" data-fines-empty>{{ emptyText() }}</p>
      }
      @if (truncated()) {
        <a
          [routerLink]="['/veiculos', vehicleId(), 'multas', 'lista']"
          data-fines-all
          class="self-center inline-flex min-h-11 items-center text-sm font-semibold text-primary-700 dark:text-primary-300"
          >Ver a lista completa, com busca</a
        >
      }
    } @else {
      <div
        class="h-48 rounded-2xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"
        role="status"
        aria-label="Carregando as multas"
      ></div>
    }
  `,
})
export class VehicleFines implements OnInit {
  private readonly fines = inject(FinesService);
  private readonly vehicles = inject(VehiclesService);
  private readonly drivers = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly access = inject(AccessService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();
  readonly plate = input.required<string>();

  protected readonly filter = signal<VehicleFinesFilter>('ALL');
  private readonly items = signal<readonly FineListItem[] | null>(null);
  private readonly total = signal(0);
  private readonly counts = signal<VehicleFinesCounts | null>(null);
  private readonly open = signal<GerenciaFinesChunk | null>(null);
  protected readonly error = signal<string | null>(null);
  /** A pessoa da equipe não vê multas: uma frase, sem falha nem "Tentar novamente". */
  protected readonly denied = signal(false);
  /** Vê multas, mas não o resumo do carro, de onde sai o valor em aberto: só esse cartão some. */
  protected readonly openDenied = signal(false);
  private readonly driverNames = signal<ReadonlyMap<string, string>>(new Map());
  private driversRequested = false;
  /** Cada pedido novo cancela o anterior: resposta velha nunca chega por último. */
  private readonly listReads = new Subject<VehicleFinesFilter>();
  private readonly numberReads = new Subject<string>();

  protected readonly options = computed(() => filterOptions(this.counts()));
  protected readonly months = computed(() => {
    const list = this.items();
    return list ? finesByMonth(list, this.driverNames(), todayIso()) : null;
  });
  protected readonly truncated = computed(() => (this.items()?.length ?? 0) < this.total());
  protected readonly openAmount = computed(() => {
    const o = this.open();
    return o ? brlFromCents(o.openAmountCents) : null;
  });
  protected readonly openDetail = computed(() => {
    const n = this.open()?.openCount;
    return n == null ? null : n === 1 ? '1 multa' : `${n} multas`;
  });
  protected readonly paidValue = computed(() => {
    const n = this.counts()?.PAID;
    return n == null ? null : String(n);
  });
  protected readonly emptyText = computed(() =>
    this.filter() === 'ALL' ? 'Nenhuma multa neste carro.' : 'Nenhuma multa nesta situação.',
  );

  constructor() {
    this.listReads
      .pipe(
        // A falha fica dentro do pedido: o fluxo segue vivo para o "Tentar novamente".
        switchMap((f) =>
          this.fines
            .query({
              vehicleId: this.vehicleId(),
              status: f === 'ALL' ? undefined : f,
              sort: 'infraction_date_desc',
              size: VEHICLE_FINES_PAGE,
            })
            .pipe(
              catchError((err: HttpErrorResponse) => {
                if (isNoAccess(err)) {
                  this.apiErrors.claim(err);
                  this.denied.set(true);
                  return EMPTY;
                }
                this.error.set(
                  this.apiErrors.messageFor(err, 'Não foi possível carregar as multas.'),
                );
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        this.items.set(page.content ?? []);
        this.total.set(page.total ?? 0);
        this.loadDriverNames();
      });

    // As contagens dos chips são o `total` do servidor por situação: o resumo de multas
    // (`GET /fines/summary`) não filtra por carro e o resumo do carro só traz as em aberto.
    this.numberReads
      .pipe(
        switchMap((vehicleId) =>
          forkJoin({
            counts: forkJoin(
              VEHICLE_FINES_FILTERS.map((f) =>
                this.fines
                  .query({ vehicleId, status: f === 'ALL' ? undefined : f, size: 1 })
                  .pipe(map((page) => [f, page.total] as const)),
              ),
            ),
            summary: this.access.admits(ROUTE_ACCESS.vehicleResult)
              ? this.vehicles.getGerenciaSummary(vehicleId).pipe(
                  catchError((err: unknown) => {
                    if (!isNoAccess(err)) return throwError(() => err);
                    this.apiErrors.claim(err);
                    return of(null);
                  }),
                )
              : of(null),
          }).pipe(
            // Sem os números os cartões ficam no esqueleto; a lista segue.
            catchError((err: HttpErrorResponse) => {
              this.apiErrors.claim(err);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ counts, summary }) => {
        this.counts.set(Object.fromEntries(counts) as VehicleFinesCounts);
        this.open.set(summary?.fines ?? null);
        this.openDenied.set(summary === null);
      });
  }

  ngOnInit(): void {
    this.reload();
  }

  protected select(filter: VehicleFinesFilter): void {
    if (filter === this.filter()) return;
    this.filter.set(filter);
    // Uma leitura nova: o aviso da falha anterior sai, e volta se esta falhar também.
    this.error.set(null);
    this.loadList();
  }

  /** Também depois de uma busca que trouxe resultado: lista, contagens e o "em aberto". */
  protected reload(): void {
    this.error.set(null);
    this.denied.set(false);
    this.loadList();
    this.numberReads.next(this.vehicleId());
  }

  private loadList(): void {
    this.items.set(null);
    this.listReads.next(this.filter());
  }

  /** Os nomes, como na lista de Multas: uma leitura só, e só se alguma multa tem motorista. */
  private loadDriverNames(): void {
    if (this.driversRequested || !(this.items() ?? []).some((f) => fineDriverId(f))) return;
    this.driversRequested = true;
    everyDriver(this.drivers, { sort: 'name_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) =>
          this.driverNames.set(new Map((res.content ?? []).map((d) => [d.id, d.name]))),
        // Sem os nomes a linha diz "Sem motorista": não trava nada.
        error: () => (this.driversRequested = false),
      });
  }
}
