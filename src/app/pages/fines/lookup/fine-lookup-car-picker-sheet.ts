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
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, from, map, mergeMap, of } from 'rxjs';
import { everyVehicle } from '../../../components/lists/every-record';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupVehicleStatus } from '../../../types/fine-lookup.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { FINE_LOOKUP_BATCH_MAX } from '../../../services/fine-lookup-batch.service';
import { LOOKUP_SHEET_CONFIRM } from './fine-lookup-row-card';
import { brlFromCents } from '../../../utils/fine-display';
import { PickedCar, carsLabel } from './fine-lookup-batch-plan';
import { CarRow, carRows, normalize } from './fine-lookup-car-rows';
import { FineLookupPlate } from './fine-lookup-plate';
import { LookupStepChrome, emitStepChrome } from './fine-lookup-now-step';

export type { PickedCar } from './fine-lookup-batch-plan';

/** Leituras do estado de cada carro em paralelo, sem disparar a frota toda de uma vez. */
const STATUS_CONCURRENCY = 4;

/**
 * Passo 1 do modal "Buscar agora" (`FineLookupNowModal`; canvas "Multas: redesenho (15/12)",
 * `MultRedBuscarAgora` a). Antes, folha própria (canvas "Buscar agora em lote", prancha 39): um, vários ou todos os
 * carros, com seletor. Busca por placa ou modelo, "Selecionar todos" com a contagem, uma caixa
 * por carro e o botão fixo "Buscar N carros · R$ X". O carro sem RENAVAM ou que já usou as 5
 * buscas do mês fica apagado com o motivo; o que não pôde ser verificado, apagado com "Tentar
 * de novo".
 */
@Component({
  selector: 'app-fine-lookup-car-picker-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FineLookupPlate],
  template: `
      <div class="flex flex-col gap-3 outline-none" data-lookup-step="pick" tabindex="-1">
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
          @if (selectable().length > 0 || checkingCount() > 0) {
            <label
              for="fine-lookup-car-all"
              class="flex items-center gap-3 min-h-[56px] px-5 lg:px-6 py-1.5 cursor-pointer
                     has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-primary-400"
            >
              <span class="flex-1 min-w-0">
                <b class="block text-[15.5px] font-semibold text-fg">Selecionar todos</b>
                @if (checkingText(); as checking) {
                  <small class="block text-[13px] text-fg-subtle mt-0.5" data-car-checking>{{
                    checking
                  }}</small>
                }
              </span>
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
        @if (truncatedText(); as cut) {
          <p class="m-0 text-sm text-fg-muted" data-car-truncated>{{ cut }}</p>
        }
      </div>

      <ng-template #footer>
        <div class="flex pt-2">
          <button
            type="button"
            data-car-run
            [class]="runButton"
            [disabled]="selectedCount() === 0 || selectedCount() > maxCars"
            (click)="confirm()"
          >
            {{ footLabel() }}
          </button>
        </div>
      </ng-template>
  `,
})
export class FineLookupCarPickerSheet implements OnInit {
  private readonly vehicles = inject(VehiclesService);
  private readonly lookup = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);
  /** Canvas "Multas: redesenho (15/12)": "Buscar N carros" é verde. */
  protected readonly runButton = `${LOOKUP_SHEET_CONFIRM} w-full`;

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
  /** Título, subtítulo e rodapé para a moldura do modal. */
  readonly chrome = output<LookupStepChrome>();

  private readonly footer = viewChild<TemplateRef<unknown>>('footer');

  private readonly all = signal<VehicleListItem[]>([]);
  private readonly statuses = signal<ReadonlyMap<string, FineLookupVehicleStatus>>(new Map());
  private readonly failed = signal<ReadonlySet<string>>(new Set());
  private readonly selected = signal<ReadonlySet<string>>(new Set());
  /**
   * "Selecionar todos" vale também para os carros ainda em verificação: entram quando o GET
   * voltar escolhível. `excluded` guarda os que a pessoa desmarcou depois.
   */
  private readonly allIntent = signal(false);
  private readonly excluded = signal<ReadonlySet<string>>(new Set());
  /** A frota passou do tamanho da página: quantos carros existem ao todo. */
  private readonly fleetTotal = signal<number | null>(null);
  protected readonly loaded = signal(false);
  private readonly listOk = signal(false);
  protected readonly query = signal('');

  protected readonly subtitle = computed(() =>
    this.platformPaid()
      ? 'Pago pela plataforma, não pela locadora.'
      : `Escolha os carros. ${brlFromCents(this.priceCents())} por veículo, na próxima fatura.`,
  );

  private readonly rows = computed<CarRow[]>(() =>
    carRows(this.all(), {
      missingIds: this.missingIds(),
      statuses: this.statuses(),
      failed: this.failed(),
      blocked: this.blocked(),
      platformPaid: this.platformPaid(),
    }),
  );

  protected readonly selectable = computed(() => this.rows().filter((r) => r.kind === 'ok'));

  protected readonly shown = computed(() => {
    const q = normalize(this.query());
    if (!q) return this.rows();
    return this.rows().filter((r) => normalize(`${r.plate} ${r.model}`).includes(q));
  });

  /** Só conta o que ainda é escolhível (um carro que virou "usado" no meio sai da conta). */
  private readonly chosen = computed(() => {
    if (this.allIntent()) {
      const out = this.excluded();
      return this.selectable().filter((r) => !out.has(r.id));
    }
    const sel = this.selected();
    return this.selectable().filter((r) => sel.has(r.id));
  });

  protected readonly checkingCount = computed(
    () => this.rows().filter((r) => r.kind === 'checking').length,
  );
  protected readonly checkingText = computed(() => {
    const n = this.checkingCount();
    return n > 0 ? `Verificando ${n === 1 ? '1 carro' : `${n} carros`}…` : null;
  });
  protected readonly truncatedText = computed(() => {
    const total = this.fleetTotal();
    const shown = this.all().length;
    return total !== null && total > shown
      ? `Mostrando os primeiros ${shown} de ${total} carros.`
      : null;
  });

  protected readonly selectedCount = computed(() => this.chosen().length);
  protected readonly allOn = computed(() =>
    this.allIntent()
      ? this.excluded().size === 0
      : this.selectable().length > 0 && this.selectedCount() === this.selectable().length,
  );
  protected readonly countText = computed(
    () => `${this.selectedCount()} de ${this.selectable().length}`,
  );

  /** Canvas 15/12: o passo 1 só escolhe; o preço total aparece na confirmação. */
  protected readonly footLabel = computed(() => {
    const n = this.selectedCount();
    if (n === 0) return 'Escolha um carro';
    if (n > FINE_LOOKUP_BATCH_MAX) return `Escolha até ${FINE_LOOKUP_BATCH_MAX} carros`;
    return `Continuar com ${carsLabel(n)}`;
  });

  constructor() {
    emitStepChrome(
      () => ({ title: 'Buscar multas agora', subtitle: this.subtitle(), footer: this.footer() ?? null, busy: false }),
      (c) => this.chrome.emit(c),
    );
  }

  protected readonly emptyText = computed(() => {
    if (this.query().trim()) return 'Nenhum carro com esse nome ou placa.';
    return this.listOk() ? 'Nenhum carro na frota.' : 'Não foi possível listar os carros agora.';
  });

  ngOnInit(): void {
    everyVehicle(this.vehicles, { sort: 'plate_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.all.set(page.content);
          this.fleetTotal.set(typeof page.total === 'number' ? page.total : null);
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
    return this.allIntent() ? !this.excluded().has(id) : this.selected().has(id);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected toggle(id: string): void {
    if (!this.selectable().some((r) => r.id === id)) return;
    const target = this.allIntent() ? this.excluded : this.selected;
    target.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    const on = !this.allOn();
    this.allIntent.set(on);
    this.excluded.set(new Set());
    this.selected.set(new Set());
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
