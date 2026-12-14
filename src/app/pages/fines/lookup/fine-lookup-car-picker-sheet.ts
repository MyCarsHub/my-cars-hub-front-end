import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, from, map, mergeMap } from 'rxjs';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupVehicleStatus } from '../../../types/fine-lookup.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { brlFromCents } from '../../../utils/fine-display';
import { dayMonth, renewsOn } from './fine-lookup-usage-copy';

/** O carro escolhido: a confirmação abre com a placa e o preço dele. */
export interface PickedCar {
  readonly id: string;
  readonly plate: string;
  readonly priceCents: number;
}

interface CarRow {
  readonly id: string;
  readonly plate: string;
  readonly title: string;
  readonly detail: string;
  /** Usou as buscas do mês: apagado, com a data em que volta. */
  readonly off: boolean;
  readonly priceCents: number;
}

/** Leituras do estado de cada carro em paralelo, sem disparar a frota toda de uma vez. */
const STATUS_CONCURRENCY = 4;

/**
 * "Buscar agora: qual carro?" (canvas "Frequência e Buscar agora (14/12)", prancha 32): só os
 * carros com RENAVAM, busca por placa ou modelo, a última conferência de cada um e, apagado, o
 * carro que já usou as buscas do mês com o dia em que volta. Os carros sem RENAVAM viram uma
 * linha que leva a completar o cadastro.
 *
 * Lista e modelo vêm de `/vehicles`; a contagem do mês e a última conferência, do GET de cada
 * carro em `fine-lookup/vehicles/{id}` (não há leitura em lote). Carro que o servidor diz não
 * consultável sai da lista.
 */
@Component({
  selector: 'app-fine-lookup-car-picker-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ListRow, ListChevron],
  styles: `
    [appListRow] .t small {
      font-size: 14px;
    }
  `,
  template: `
    <app-bottom-sheet
      #sheetRef
      title="Buscar agora: qual carro?"
      [subtitle]="subtitle()"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-3">
        <label
          for="fine-lookup-car-search"
          class="flex items-center gap-2 min-h-[48px] px-4 rounded-xl border border-edge-field bg-surface-muted
                 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-400"
        >
          <svg
            class="size-[18px] text-fg-subtle flex-none"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <span class="sr-only">Buscar carro por placa ou modelo</span>
          <input
            id="fine-lookup-car-search"
            type="search"
            data-car-search
            placeholder="Placa ou modelo"
            autocomplete="off"
            class="flex-1 min-w-0 bg-transparent text-base text-fg-body outline-none placeholder:text-fg-subtle"
            [value]="query()"
            (input)="onQuery($event)"
          />
        </label>

        <div class="-mx-5 lg:-mx-6" data-car-list>
          @for (car of shown(); track car.id) {
            @if (car.off) {
              <div appListRow locked [attr.data-car-off]="car.id">
                <span [class]="plateClass" aria-hidden="true">
                  <i class="block h-[7px] bg-blue-900"></i>
                  <span class="text-center text-xs font-bold tracking-wide pt-0.5 pb-1">{{
                    car.plate
                  }}</span>
                </span>
                <span class="t">
                  <b>{{ car.title }}</b>
                  <small
                    ><span class="sr-only">Placa {{ car.plate }}. </span>{{ car.detail }}</small
                  >
                </span>
              </div>
            } @else {
              <button type="button" appListRow [attr.data-car]="car.id" (click)="pick(car)">
                <span [class]="plateClass" aria-hidden="true">
                  <i class="block h-[7px] bg-blue-900"></i>
                  <span class="text-center text-xs font-bold tracking-wide pt-0.5 pb-1">{{
                    car.plate
                  }}</span>
                </span>
                <span class="t">
                  <b>{{ car.title }}</b>
                  <small
                    ><span class="sr-only">Placa {{ car.plate }}. </span>{{ car.detail }}</small
                  >
                </span>
                <app-list-chevron />
              </button>
            }
          } @empty {
            @if (loaded()) {
              <p class="px-5 lg:px-6 py-2 text-sm text-fg-muted" data-car-empty>
                {{ emptyText() }}
              </p>
            }
          }
        </div>

        @if (missingText(); as text) {
          <p>
            <button
              type="button"
              data-car-renavam
              class="inline-flex items-center min-h-[44px] text-sm font-semibold text-primary-700 dark:text-primary-300
                     underline underline-offset-[3px] rounded text-left
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              (click)="completeRenavam()"
            >
              {{ text }}: completar
            </button>
          </p>
        }
      </div>

      <div sheetFooter class="flex pt-2 lg:justify-end">
        <button
          type="button"
          class="w-full lg:w-auto min-h-[48px] px-5 rounded-xl border border-edge text-sm font-semibold text-fg-soft
                 hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          (click)="sheetRef.requestClose()"
        >
          Cancelar
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupCarPickerSheet implements OnInit {
  private readonly vehicles = inject(VehiclesService);
  private readonly lookup = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);

  /** Ids dos carros sem RENAVAM (FEAT-0624); `null` sem o campo no ar. */
  readonly missingIds = input<readonly string[] | null>(null);
  readonly missingCount = input(0);
  /** Preço do "Buscar agora" do servidor (uso do mês), para o texto de cima. */
  readonly priceCents = input.required<number>();
  /** `yyyy-MM` do uso: o dia em que o limite do carro volta quando o GET não diz. */
  readonly month = input<string | null>(null);

  readonly picked = output<PickedCar>();
  /** "<n> carros sem RENAVAM não aparecem aqui: completar". */
  readonly renavamRequested = output<void>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  private readonly all = signal<VehicleListItem[]>([]);
  private readonly statuses = signal<ReadonlyMap<string, FineLookupVehicleStatus>>(new Map());
  protected readonly loaded = signal(false);
  private readonly listOk = signal(false);
  protected readonly query = signal('');

  protected readonly plateClass =
    'flex flex-col w-14 flex-none rounded overflow-hidden bg-white text-neutral-900 ring-[1.5px] ring-inset ring-neutral-800';

  protected readonly subtitle = computed(
    () =>
      `Só carros com RENAVAM. Cada busca custa ${brlFromCents(this.priceCents())} e entra na próxima fatura.`,
  );

  /** Fora: vendidos, os sem RENAVAM que o backend listou, e os que o GET diz não consultáveis. */
  private readonly rows = computed<CarRow[]>(() => {
    const missing = new Set(this.missingIds() ?? []);
    const statuses = this.statuses();
    const month = this.month();
    const rows: CarRow[] = [];
    for (const v of this.all()) {
      if (v.sold || missing.has(v.id)) continue;
      const st = statuses.get(v.id);
      if (st && !st.queryable) continue;
      rows.push(row(v, st, month, this.priceCents()));
    }
    return rows;
  });

  protected readonly shown = computed(() => {
    const q = normalize(this.query());
    if (!q) return this.rows();
    return this.rows().filter((r) => normalize(`${r.plate} ${r.title}`).includes(q));
  });

  protected readonly emptyText = computed(() => {
    if (this.query().trim()) return 'Nenhum carro com essa placa ou modelo.';
    return this.all().length === 0 && !this.listOk()
      ? 'Não foi possível listar os carros agora.'
      : 'Nenhum carro com RENAVAM.';
  });

  protected readonly missingText = computed(() => {
    const n = this.missingCount();
    if (n <= 0) return null;
    return n === 1
      ? '1 carro sem RENAVAM não aparece aqui'
      : `${n} carros sem RENAVAM não aparecem aqui`;
  });

  /** Depois dos inputs: os ids sem RENAVAM decidem quais carros pedem o GET do estado. */
  ngOnInit(): void {
    this.vehicles
      .list({ size: 500, sort: 'plate_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.all.set(page.content);
          this.listOk.set(true);
          this.loaded.set(true);
          this.loadStatuses(page.content);
        },
        error: () => this.loaded.set(true),
      });
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected pick(car: CarRow): void {
    if (car.off) return;
    this.picked.emit({ id: car.id, plate: car.plate, priceCents: car.priceCents });
    this.sheet().requestClose();
  }

  protected completeRenavam(): void {
    this.renavamRequested.emit();
    this.sheet().requestClose();
  }

  private loadStatuses(list: readonly VehicleListItem[]): void {
    const missing = new Set(this.missingIds() ?? []);
    const ids = list.filter((v) => !v.sold && !missing.has(v.id)).map((v) => v.id);
    from(ids)
      .pipe(
        mergeMap(
          (id) =>
            this.lookup.vehicle(id).pipe(
              map((st) => [id, st] as const),
              catchError(() => EMPTY),
            ),
          STATUS_CONCURRENCY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([id, st]) => this.statuses.update((current) => new Map(current).set(id, st)));
  }
}

function row(
  v: VehicleListItem,
  st: FineLookupVehicleStatus | undefined,
  month: string | null,
  fallbackPrice: number,
): CarRow {
  const title = `${v.model} · ${v.yearModel}`;
  const base = { id: v.id, plate: v.plate, title, priceCents: st?.priceCents ?? fallbackPrice };
  const used = st
    ? st.limitReason === 'VEHICLE' || st.manualLookupsThisMonth >= st.manualLimit
    : false;
  if (st && used) {
    const back = st.limitAvailableOn
      ? dayMonth(st.limitAvailableOn)
      : month
        ? renewsOn(month)
        : null;
    const count = `${st.manualLookupsThisMonth} de ${st.manualLimit} buscas deste carro no mês`;
    return { ...base, off: true, detail: back ? `${count} · Volta em ${back}` : count };
  }
  const detail = st?.lastRun
    ? `Última conferência: ${dayMonth(st.lastRun.date)}`
    : st
      ? 'Ainda sem conferência'
      : '';
  return { ...base, off: false, detail };
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, ' ')
    .trim()
    .toLowerCase();
}
