import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { ListChevron, ListGroup, ListRow } from '../core/list-group/list-group';
import { StatusChip } from '../core/status-chip/status-chip';
import { everyVehicle } from '../lists/every-record';
import { FinesService } from '../../services/fines.service';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import { FineFilters, FineListItem } from '../../types/fine.types';
import { FINE_STATUS_META } from '../../utils/status-maps';
import { formatPlate } from '../../utils/display-format';
import { brlFromCents, isAutoFine, rentalPeriodLabel, shortDate } from '../../utils/fine-display';

/** Quantas multas a seção mostra (as mais recentes); a nota do título diz o total. */
const LIMIT = 10;

type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'done'; readonly items: readonly FineListItem[]; readonly total: number }
  | { readonly kind: 'failed' };

/**
 * FEAT-0596 — "Multas do período" no detalhe do aluguel e "Multas" no detalhe do motorista
 * (prancha 9). A multa é dado ligado: aparece em cada coisa a que está ligada e abre o
 * próprio detalhe. Consulta pelo `FinesService.query`, que não mexe na página Multas.
 *
 * - `rentalId`: as multas ligadas a este aluguel; a linha diz quando e se veio da consulta.
 * - `driverId`: todas as multas do motorista; a linha diz quando e de qual aluguel.
 */
@Component({
  selector: 'app-linked-fines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ListGroup, ListRow, ListChevron, StatusChip],
  host: { class: 'block' },
  template: `
    @if (inSheet() && total() > shown()) {
      <p data-fines-count class="m-0 pb-2 text-sm text-fg-muted tabular-nums">As {{ shown() }} mais recentes de {{ total() }}</p>
    }
    <app-list-group [heading]="inSheet() ? null : heading()" [headInside]="headInside()" [flat]="inSheet()" [class.-mx-card]="inSheet()">
      @if (!inSheet() && total() > shown()) {
        <span groupNote data-fines-count class="pb-2 px-1.5 text-[13px] text-fg-muted tabular-nums">
          As {{ shown() }} mais recentes de {{ total() }}
        </span>
      }
      @switch (state().kind) {
        @case ('loading') {
          <div appListRow><span class="t"><small>Carregando multas…</small></span></div>
        }
        @case ('failed') {
          <div appListRow role="alert"><span class="t"><small>Não foi possível carregar as multas.</small></span></div>
        }
        @default {
          @for (f of items(); track f.id) {
            <a appListRow data-linked-fine [routerLink]="['/multas', f.id]">
              <span class="t">
                <b>{{ f.description }}</b>
                <small class="tabular-nums">{{ line(f) }}</small>
              </span>
              <span class="flex flex-col items-end gap-1 flex-none">
                <span class="v tabular-nums">{{ money(f.amountCents) }}</span>
                <app-status-chip size="sm" [colorClass]="statusChip(f)">{{ statusLabel(f) }}</app-status-chip>
              </span>
              <app-list-chevron />
            </a>
          } @empty {
            <div appListRow data-linked-fines-empty>
              <span class="t"><small>{{ emptyText() }}</small></span>
            </div>
          }
        }
      }
    </app-list-group>
  `,
})
export class LinkedFinesCard {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly next = inject(UiNext).on;

  readonly rentalId = input<string | null>(null);
  readonly driverId = input<string | null>(null);
  /** Placa do carro do aluguel; sem ela (motorista), a seção busca as placas da frota. */
  readonly vehiclePlate = input<string | null>(null);
  /** Visual novo: o título dentro do cartão, como os outros cartões da página. */
  readonly headInside = input(false, { transform: booleanAttribute });
  /** Dentro de uma folha, que já diz "Multas": só as linhas. */
  readonly inSheet = input(false, { transform: booleanAttribute });
  /** O detalhe do aluguel usa '—' enquanto o carro não carregou: é o mesmo que ausente. */
  private readonly knownPlate = computed(() => {
    const p = (this.vehiclePlate() ?? '').trim();
    return p && p !== '—' ? formatPlate(p) : null;
  });

  protected readonly state = signal<LoadState>({ kind: 'loading' });
  private readonly plates = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly heading = computed(() => (this.rentalId() ? 'Multas do período' : 'Multas'));
  protected readonly items = computed(() => {
    const s = this.state();
    return s.kind === 'done' ? s.items : [];
  });
  protected readonly shown = computed(() => this.items().length);
  protected readonly total = computed(() => {
    const s = this.state();
    return s.kind === 'done' ? s.total : 0;
  });
  protected readonly emptyText = computed(() =>
    this.rentalId()
      ? 'Nenhuma multa do carro neste aluguel.'
      : 'Nenhuma multa ligada a este motorista.',
  );

  private readonly filters = computed<FineFilters | null>(() => {
    const rentalId = this.rentalId();
    const driverId = this.driverId();
    if (rentalId) return { rentalId, sort: 'infraction_date_desc', page: 0, size: LIMIT };
    if (driverId) return { driverId, sort: 'infraction_date_desc', page: 0, size: LIMIT };
    return null;
  });

  constructor() {
    toObservable(this.filters)
      .pipe(
        switchMap((filters) => {
          if (!filters) return of<LoadState>({ kind: 'done', items: [], total: 0 });
          this.state.set({ kind: 'loading' });
          return this.finesService.query(filters).pipe(
            map((res): LoadState => ({
              kind: 'done',
              items: res.content ?? [],
              total: res.total ?? 0,
            })),
            catchError(() => of<LoadState>({ kind: 'failed' })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((state) => {
        this.state.set(state);
        if (!this.knownPlate() && state.kind === 'done' && state.items.length > 0) {
          this.loadPlates();
        }
      });
  }

  /** Motorista: as multas podem ser de carros diferentes; a linha começa pela placa. */
  private loadPlates(): void {
    if (this.plates().size > 0) return;
    everyVehicle(this.vehiclesService, { sort: 'plate_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          const m = new Map<string, string>();
          for (const v of res.content ?? []) m.set(v.id, formatPlate(v.plate));
          this.plates.set(m);
        },
        error: () => this.plates.set(new Map()),
      });
  }

  /**
   * "RTA-2C81 · 02/12 · achada na consulta" ou "RTA-2C81 · 02/12 · Aluguel de 28/11 a 12/12".
   * No visual novo, com vírgulas, e sem a placa no aluguel: o carro é um só e já está no topo.
   */
  protected line(f: FineListItem): string {
    const plate = this.knownPlate() ?? this.plates().get(f.vehicleId);
    const parts = [this.next() && this.rentalId() ? '' : plate, shortDate(f.infractionDate)];
    if (this.rentalId()) {
      if (isAutoFine(f)) parts.push('achada na consulta');
    } else {
      parts.push(f.rental ? `Aluguel de ${rentalPeriodLabel(f.rental)}` : 'sem aluguel ligado');
    }
    return parts.filter(Boolean).join(this.next() ? ', ' : ' · ');
  }

  protected money(cents: number): string {
    return brlFromCents(cents);
  }

  protected statusLabel(f: FineListItem): string {
    return FINE_STATUS_META[f.status]?.label ?? f.status;
  }

  protected statusChip(f: FineListItem): string {
    return FINE_STATUS_META[f.status]?.chip ?? 'bg-surface-sunken next:bg-chip-neutral text-fg-muted';
  }
}
