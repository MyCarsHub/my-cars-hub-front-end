import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, debounceTime, distinctUntilChanged, filter, takeUntil } from 'rxjs';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { PillTabOption, PillTabs } from '../../components/core/pill-tabs/pill-tabs';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../components/kpi-card/kpi-glyph';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { todayIso } from '../../components/vehicles/insurance-form-fields/insurance-utils';
import { ApiErrorService } from '../../services/api-error.service';
import { FleetFinanceService } from '../../services/fleet-finance.service';
import { IpvaFleetSummary } from '../../types/fleet-finance.types';
import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import { mediaQuerySignal } from '../../utils/viewport';
import {
  IPVA_STATUS_FILTERS,
  IpvaFleetViewRow,
  IpvaStatusFilter,
  brlCents,
  ipvaYearOptions,
  ptDayMonth,
  toViewRow,
} from './ipva-fleet-list';
import { AddIpvaSheet } from './components/add-ipva-sheet';
import { FleetIpva } from './components/fleet-ipva';

const IPVA_PAGE_SIZE = 20;
/** Espera depois da última tecla da busca. */
const IPVA_SEARCH_DEBOUNCE_MS = 300;

/**
 * IPVA da frota inteira, por exercício (STORY-VEHICLE-FINANCE). Os números do topo vêm prontos
 * de `/ipva/summary` — a tela não soma a lista, que é paginada. Tocar numa linha abre a seção de
 * IPVA da Gerência daquele carro, no mesmo ano. "Adicionar IPVA" escolhe um carro sem IPVA no
 * ano e gera as parcelas com o mesmo formulário da Gerência.
 */
@Component({
  selector: 'app-ipva-fleet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    AddIpvaSheet,
    AlertBanner,
    DefaultPageLayout,
    FleetIpva,
    KpiCard,
    KpiGlyph,
    PillTabs,
    StatusChip,
  ],
  templateUrl: './ipva-fleet.html',
})
export class IpvaFleet implements OnInit {
  private readonly service = inject(FleetFinanceService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** Visual novo: a página é o `FleetIpva`; um pedido de hoje ainda a caminho é largado. */
  protected readonly newLook = inject(UiNext).on;
  protected readonly can = recordRights('EXPENSES');
  private readonly handedOver = toObservable(this.newLook).pipe(filter(Boolean));
  /** `md`: daí para cima é tabela, abaixo é cartão. */
  protected readonly wide = mediaQuerySignal('(min-width: 48rem)');

  protected readonly today = todayIso();
  protected readonly currentYear = Number(this.today.slice(0, 4));
  protected readonly year = signal(this.currentYear);
  protected readonly status = signal<IpvaStatusFilter>('ALL');
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly term = signal('');

  protected readonly summary = signal<IpvaFleetSummary | null>(null);
  protected readonly summaryLoading = signal(true);
  protected readonly summaryError = signal<string | null>(null);

  protected readonly rows = signal<IpvaFleetViewRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly total = signal(0);
  /** Troca a cada ano/aba: a lista é refeita e a cascata de entrada recomeça. */
  private readonly epoch = signal(0);
  protected readonly epochs = computed(() => [{ id: this.epoch() }]);

  private listSub: Subscription | null = null;
  private summarySub: Subscription | null = null;

  // ---- folha "Adicionar IPVA" ---------------------------------------------
  protected readonly sheetOpen = signal(false);
  protected readonly yearTabs = computed<readonly PillTabOption<string>[]>(() =>
    ipvaYearOptions(this.currentYear).map((y) => ({
      value: String(y),
      label: String(y),
      testId: `year-${y}`,
    })),
  );

  /** Só "Todos" leva número: é o único que o resumo conta sem ambiguidade. */
  protected readonly statusTabs = computed<readonly PillTabOption<IpvaStatusFilter>[]>(() => {
    const all = this.summary()?.vehiclesWithIpva;
    return IPVA_STATUS_FILTERS.map((f) => ({
      value: f.value,
      label: f.label,
      shortLabel: f.short,
      count: f.value === 'ALL' && all != null ? all : undefined,
      testId: `status-${f.value}`,
    }));
  });

  protected readonly kpiLoading = computed(() => this.summaryLoading() && !this.summary());
  protected readonly hasAny = computed(() => (this.summary()?.vehiclesWithIpva ?? 0) > 0);
  protected readonly anyFilter = computed(
    () => this.term().trim() !== '' || this.status() !== 'ALL',
  );
  protected readonly totalPages = computed(() =>
    this.total() === 0 ? 1 : Math.ceil(this.total() / IPVA_PAGE_SIZE),
  );

  protected readonly paidRatio = computed<number | null>(() => {
    const s = this.summary();
    return s && s.totalCents > 0 ? s.paidCents / s.totalCents : null;
  });

  protected readonly totalCaption = computed(() => {
    const n = this.summary()?.vehiclesWithIpva ?? 0;
    return n === 1 ? '1 veículo' : `${n} veículos`;
  });

  protected readonly paidCaption = computed(() => {
    const r = this.paidRatio();
    return r === null ? 'nada lançado' : `${Math.round(r * 100)}% do total`;
  });

  protected readonly openCaption = computed(() => {
    const due = this.summary()?.nextDueDate;
    return due ? `próximo em ${ptDayMonth(due)}` : 'nada a vencer';
  });

  protected readonly overdueCaption = computed(() => {
    const s = this.summary();
    return s && s.overdueCents > 0 ? brlCents(s.overdueCents) : 'nenhuma';
  });

  protected readonly resultsText = computed(() => {
    const n = this.total();
    return n === 0 ? 'Nenhum resultado' : n === 1 ? '1 veículo' : `${n} veículos`;
  });

  ngOnInit(): void {
    if (this.newLook()) return;
    this.searchControl.valueChanges
      .pipe(
        debounceTime(IPVA_SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((q) => {
        this.term.set(q);
        this.loadList(0);
      });
    this.reloadAll();
  }

  protected reloadAll(): void {
    this.loadSummary();
    this.loadList(0);
  }

  private loadSummary(): void {
    this.summarySub?.unsubscribe();
    this.summaryLoading.set(true);
    this.summaryError.set(null);
    const year = this.year();
    this.summarySub = this.service.ipvaSummary(year).pipe(takeUntil(this.handedOver)).subscribe({
      next: (s) => {
        this.summary.set(s);
        this.summaryLoading.set(false);
      },
      error: (err: unknown) => {
        this.summaryLoading.set(false);
        this.summary.set(null);
        this.summaryError.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar o resumo do IPVA.'),
        );
      },
    });
  }

  protected loadList(page: number): void {
    this.listSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    const status = this.status();
    this.listSub = this.service
      .ipvaList({
        year: this.year(),
        status: status === 'ALL' ? undefined : status,
        q: this.term(),
        page,
        size: IPVA_PAGE_SIZE,
      })
      .pipe(takeUntil(this.handedOver))
      .subscribe({
        next: (res) => {
          this.rows.set((res.content ?? []).map(toViewRow));
          this.total.set(res.total ?? 0);
          this.page.set(res.page ?? page);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.rows.set([]);
          this.total.set(0);
          this.error.set(
            this.apiErrors.messageFor(err, 'Não foi possível carregar o IPVA da frota.'),
          );
        },
      });
  }

  protected selectYear(value: string): void {
    const year = Number(value);
    if (year === this.year()) return;
    this.year.set(year);
    this.epoch.update((n) => n + 1);
    this.reloadAll();
  }

  protected selectStatus(value: IpvaStatusFilter): void {
    if (value === this.status()) return;
    this.status.set(value);
    this.epoch.update((n) => n + 1);
    this.loadList(0);
  }

  protected clearFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.term.set('');
    this.status.set('ALL');
    this.epoch.update((n) => n + 1);
    this.loadList(0);
  }

  protected prev(): void {
    if (this.page() > 0) this.loadList(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.loadList(this.page() + 1);
  }

  protected openRow(row: IpvaFleetViewRow): void {
    void this.router.navigate(['/veiculos', row.row.vehicleId, 'ipva'], {
      queryParams: { ipva: row.row.year },
    });
  }

  protected onRowKey(event: KeyboardEvent, row: IpvaFleetViewRow): void {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.openRow(row);
  }

  protected openSheet(): void {
    this.sheetOpen.set(true);
  }
}
