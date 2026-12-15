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
import { catchError, from, map, mergeMap, of } from 'rxjs';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupVehicleStatus } from '../../../types/fine-lookup.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { FINE_LOOKUP_BATCH_MAX, blockedReason } from '../../../services/fine-lookup-batch.service';
import { brlFromCents } from '../../../utils/fine-display';
import { PickedCar, carsLabel } from './fine-lookup-batch-plan';
import { FineLookupPlate } from './fine-lookup-plate';

export type { PickedCar } from './fine-lookup-batch-plan';

/**
 * `ok`: escolhível. `renavam`: sem RENAVAM. `used`: já usou as buscas do mês. `blocked`: o
 * servidor recusou no último envio. `checking`: o GET do carro ainda não voltou. `failed`: o GET
 * falhou, com "Tentar de novo". Só `ok` marca.
 */
type CarRowKind = 'ok' | 'renavam' | 'used' | 'blocked' | 'checking' | 'failed';

interface CarRow {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly reason: string;
  readonly kind: CarRowKind;
  readonly lastRunDate: string | null;
}

/** Leituras do estado de cada carro em paralelo, sem disparar a frota toda de uma vez. */
const STATUS_CONCURRENCY = 4;

/**
 * "Buscar agora" (canvas "Buscar agora em lote (15/12)", prancha 39): um, vários ou todos os
 * carros, com seletor. Busca por placa ou modelo, "Selecionar todos" com a contagem, uma caixa
 * por carro e o botão fixo "Buscar N carros · R$ X". O carro sem RENAVAM ou que já usou as 5
 * buscas do mês fica apagado com o motivo; o que não pôde ser verificado, apagado com "Tentar
 * de novo".
 */
@Component({
  selector: 'app-fine-lookup-car-picker-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, FineLookupPlate],
  template: `
    <app-bottom-sheet
      #sheetRef
      title="Buscar agora"
      size="lg"
      [subtitle]="subtitle()"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-3">
        <label
          for="fine-lookup-car-search"
          class="flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-edge-field bg-surface-muted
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

        <div class="-mx-5 lg:-mx-6 flex flex-col" data-car-list>
          @if (selectable().length > 0) {
            <label
              for="fine-lookup-car-all"
              class="flex items-center gap-3 min-h-[56px] px-5 lg:px-6 py-1.5 cursor-pointer
                     has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-primary-400"
            >
              <span class="flex-1 min-w-0 text-[15.5px] font-semibold text-fg"
                >Selecionar todos</span
              >
              <span class="text-sm text-fg-muted tabular-nums whitespace-nowrap" data-car-count>{{
                countText()
              }}</span>
              <input
                id="fine-lookup-car-all"
                type="checkbox"
                data-car-all
                class="size-[22px] m-0 flex-none accent-primary-500 cursor-pointer"
                [checked]="allOn()"
                (change)="toggleAll()"
              />
            </label>
          }
          @for (car of shown(); track car.id) {
            <label
              [attr.for]="'fine-lookup-car-' + car.id"
              class="flex items-center gap-3 min-h-[56px] px-5 lg:px-6 py-1.5
                     has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-primary-400"
              [class.cursor-pointer]="car.kind === 'ok'"
              [attr.data-car]="car.id"
              [attr.data-car-kind]="car.kind"
            >
              <app-fine-lookup-plate [plate]="car.plate" [class.opacity-45]="car.kind !== 'ok'" />
              <span class="flex-1 min-w-0">
                <b
                  class="block text-[15.5px] font-semibold text-fg truncate"
                  [class.opacity-45]="car.kind !== 'ok'"
                  ><span class="sr-only">Placa {{ car.plate }}. </span>{{ car.model }}</b
                >
                @if (car.reason) {
                  <small class="block text-[13px] text-fg-subtle mt-0.5" data-car-reason>{{
                    car.reason
                  }}</small>
                }
              </span>
              @if (car.kind === 'failed') {
                <button
                  type="button"
                  data-car-retry
                  class="shrink-0 inline-flex items-center min-h-[44px] px-2 text-sm font-semibold text-primary-700
                         dark:text-primary-300 underline underline-offset-[3px] rounded
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  [attr.aria-label]="'Tentar verificar de novo o ' + car.plate"
                  (click)="retry($event, car.id)"
                >
                  Tentar de novo
                </button>
              }
              <input
                type="checkbox"
                class="size-[22px] m-0 flex-none accent-primary-500 cursor-pointer disabled:cursor-default disabled:opacity-45"
                [id]="'fine-lookup-car-' + car.id"
                [checked]="isOn(car.id)"
                [disabled]="car.kind !== 'ok'"
                (change)="toggle(car.id)"
              />
            </label>
          } @empty {
            @if (loaded()) {
              <p class="px-5 lg:px-6 py-4 text-sm text-fg-muted" data-car-empty>
                {{ emptyText() }}
              </p>
            }
          }
        </div>
      </div>

      <div sheetFooter class="flex pt-2">
        <button
          type="button"
          data-car-run
          class="w-full min-h-[48px] px-5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-[15px] font-semibold
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60"
          [disabled]="selectedCount() === 0 || selectedCount() > maxCars"
          (click)="confirm()"
        >
          {{ footLabel() }}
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
  /** Preço do "Buscar agora" do servidor (uso do mês). */
  readonly priceCents = input.required<number>();
  /** "Ver como" do admin: a busca é paga pela plataforma. */
  readonly platformPaid = input(false);
  /** Carros que o servidor recusou no último envio (id → código do motivo). */
  readonly blocked = input<ReadonlyMap<string, string>>(new Map());
  /** Ids marcados ao abrir (o resto de um envio recusado). */
  readonly preselected = input<readonly string[]>([]);

  protected readonly maxCars = FINE_LOOKUP_BATCH_MAX;

  readonly picked = output<readonly PickedCar[]>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  private readonly all = signal<VehicleListItem[]>([]);
  private readonly statuses = signal<ReadonlyMap<string, FineLookupVehicleStatus>>(new Map());
  private readonly failed = signal<ReadonlySet<string>>(new Set());
  private readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly loaded = signal(false);
  private readonly listOk = signal(false);
  protected readonly query = signal('');

  protected readonly subtitle = computed(() =>
    this.platformPaid()
      ? 'Pago pela plataforma, não pela locadora.'
      : `${brlFromCents(this.priceCents())} por carro, na próxima fatura.`,
  );

  private readonly rows = computed<CarRow[]>(() => {
    const missing = new Set(this.missingIds() ?? []);
    const statuses = this.statuses();
    const failed = this.failed();
    const blocked = this.blocked();
    const platformPaid = this.platformPaid();
    return this.all()
      .filter((v) => !v.sold)
      .map((v) =>
        row(v, {
          st: statuses.get(v.id),
          failed: failed.has(v.id),
          missing: missing.has(v.id),
          blockedCode: blocked.get(v.id) ?? null,
          // "Ver como" do admin: pago pela plataforma, sem o limite de 5 buscas por carro.
          platformPaid,
        }),
      );
  });

  protected readonly selectable = computed(() => this.rows().filter((r) => r.kind === 'ok'));

  protected readonly shown = computed(() => {
    const q = normalize(this.query());
    if (!q) return this.rows();
    return this.rows().filter((r) => normalize(`${r.plate} ${r.model}`).includes(q));
  });

  /** Só conta o que ainda é escolhível (um carro que virou "usado" no meio sai da conta). */
  private readonly chosen = computed(() => {
    const sel = this.selected();
    return this.selectable().filter((r) => sel.has(r.id));
  });

  protected readonly selectedCount = computed(() => this.chosen().length);
  protected readonly allOn = computed(
    () => this.selectable().length > 0 && this.selectedCount() === this.selectable().length,
  );
  protected readonly countText = computed(
    () => `${this.selectedCount()} de ${this.selectable().length}`,
  );

  protected readonly footLabel = computed(() => {
    const n = this.selectedCount();
    if (n === 0) return 'Escolha um carro';
    if (n > FINE_LOOKUP_BATCH_MAX) return `Escolha até ${FINE_LOOKUP_BATCH_MAX} carros`;
    return `Buscar ${carsLabel(n)} · ${brlFromCents(n * this.priceCents())}`;
  });

  protected readonly emptyText = computed(() => {
    if (this.query().trim()) return 'Nenhum carro com esse nome ou placa.';
    return this.listOk() ? 'Nenhum carro na frota.' : 'Não foi possível listar os carros agora.';
  });

  ngOnInit(): void {
    this.vehicles
      .list({ size: 500, sort: 'plate_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.all.set(page.content);
          this.listOk.set(true);
          this.loaded.set(true);
          this.selected.set(new Set(this.preselected()));
          const missing = new Set(this.missingIds() ?? []);
          this.fetchStatuses(
            page.content.filter((v) => !v.sold && !missing.has(v.id)).map((v) => v.id),
          );
        },
        error: () => this.loaded.set(true),
      });
  }

  protected isOn(id: string): boolean {
    return this.selected().has(id);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected toggle(id: string): void {
    if (!this.selectable().some((r) => r.id === id)) return;
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selected.set(this.allOn() ? new Set() : new Set(this.selectable().map((r) => r.id)));
  }

  protected confirm(): void {
    const cars = this.chosen().map((r): PickedCar => ({
      id: r.id,
      plate: r.plate,
      model: r.model,
      lastRunDate: r.lastRunDate,
    }));
    if (cars.length === 0) return;
    this.picked.emit(cars);
    this.sheet().requestClose();
  }

  protected retry(event: Event, id: string): void {
    // O botão mora dentro do <label>: sem isto o clique também marcaria a caixa.
    event.preventDefault();
    this.failed.update((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    this.fetchStatuses([id]);
  }

  private fetchStatuses(ids: readonly string[]): void {
    from(ids)
      .pipe(
        mergeMap(
          (id) =>
            this.lookup.vehicle(id).pipe(
              map((st) => ({ id, st }) as const),
              catchError(() => of({ id, st: null })),
            ),
          STATUS_CONCURRENCY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ id, st }) => {
        if (st) this.statuses.update((current) => new Map(current).set(id, st));
        else this.failed.update((current) => new Set(current).add(id));
      });
  }
}

function row(
  v: VehicleListItem,
  o: {
    st: FineLookupVehicleStatus | undefined;
    failed: boolean;
    missing: boolean;
    blockedCode: string | null;
    platformPaid: boolean;
  },
): CarRow {
  const { st, failed, missing } = o;
  const base = {
    id: v.id,
    plate: v.plate,
    model: `${v.model} · ${v.yearModel}`,
    lastRunDate: st?.lastRun?.date ?? null,
  };
  if (missing || (st && !st.queryable)) return { ...base, kind: 'renavam', reason: 'Sem RENAVAM' };
  if (o.blockedCode !== null) {
    return { ...base, kind: 'blocked', reason: blockedReason(o.blockedCode) };
  }
  if (!st) {
    return failed
      ? { ...base, kind: 'failed', reason: 'Não foi possível verificar' }
      : { ...base, kind: 'checking', reason: 'Verificando…' };
  }
  if (
    !o.platformPaid &&
    (st.limitReason === 'VEHICLE' || st.manualLookupsThisMonth >= st.manualLimit)
  ) {
    return { ...base, kind: 'used', reason: `Já buscou ${st.manualLimit} vezes este mês` };
  }
  return { ...base, kind: 'ok', reason: '' };
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, ' ')
    .trim()
    .toLowerCase();
}
