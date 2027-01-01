import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { everyDriver, everyVehicle } from '../../components/lists/every-record';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { isImpersonationToken } from '../company-settings/integrations/asaas-integration.viewer';
import { RentalService } from './rental.service';
import { type RemovalPage, RentalRemovalService } from './rental-removal.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import {
  RENTAL_STATUS_OPTIONS,
  RentalListItemDto,
  RentalStatus,
} from '../../types/rental.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { DriverListItem } from '../../types/driver.types';
import { DashboardService } from '../../services/dashboard.service';
import { UiNext } from '../../services/ui-next.service';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListPeriod, ListSummary, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { ListLoad } from '../../components/lists/list-load';
import { ListTotals } from '../../components/lists/list-totals';
import { type RentalAction, RentalRecords } from './components/rental-records';
import { RentalDue, isDueTab } from './due/rental-due';
import { actionLabel, actionMessage, actionVariant } from './rental-action-words';
import {
  type RentalPeriodKey,
  type RentalTab,
  type RentalTotal,
  periodKeyOf,
  periodOptions,
  periodRange,
  rentalKpis,
  rentalTabs,
  rentalTotalSources,
} from './rental-list-kpis';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { FilterButton, FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { formatPersonName, formatPlate } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { PersonNamePipe } from '../../pipes/person-name.pipe';

/**
 * Chips de status. Mesma fonte do `<select>` do painel de filtros — só
 * reprojetada no contrato do `FilterChipGroup` (`value` + `label`).
 */
const STATUS_CHIPS: readonly FilterChipOption<RentalStatus | ''>[] = RENTAL_STATUS_OPTIONS;

@Component({
  selector: 'app-rentals-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    VehicleLabelPipe,
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    RentalRecords,
    ListCreate,
    ListKpiCards,
    ListPeriod,
    ListSummary,
    ListToolbar,
    AlertBanner,
    FilterChipGroup,
    FilterButton,
    FilterSheet,
  ],
  templateUrl: './rentals-list.html',
})
export class RentalsList implements OnInit {
  private readonly rentalService = inject(RentalService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly notifications = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionService);
  protected readonly access = inject(AccessService);
  protected readonly ui = inject(UiNext);
  protected readonly removal = inject(RentalRemovalService);
  private readonly life = inject(DestroyRef);
  private readonly injector = inject(Injector);

  /**
   * O MOTORISTA enxerga os proprios alugueis e nada da frota: `/v1/vehicles` e
   * `/v1/drivers` sao 403 para ele, entao a tela nao os chama (a linha ja traz placa,
   * modelo e nome) e nao oferece o que e do dono. O papel vem do token, a mesma fonte do
   * `roleGuard`; o que cada pessoa da equipe ve e muda responde o `AccessService`.
   */
  protected readonly isDriver = this.session.getCompanyRoleFromToken() === 'DRIVER';

  /** Debounce handle for desktop auto-search. */
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  /** Opções do `<select>` de status dentro do painel "Filtros". */
  protected readonly statusOptions = RENTAL_STATUS_OPTIONS;
  protected readonly statusChips = STATUS_CHIPS;

  /** «Com atraso», do painel (`?emAtraso=true`) ou da aba: só aluguéis com cobrança vencida. */
  protected readonly overdueFilter = signal(false);
  /** As abas «Vencem hoje» e «Próximos 7 dias»: nelas a lista vem daqui, e não do serviço. */
  protected readonly due = new RentalDue(this.overdueFilter);
  private readonly source = computed(() => (this.due.tab() ? this.due : this.rentalService));

  protected readonly items = computed(() => this.source().items());
  protected readonly loading = computed(() => this.source().loading());
  /** Falha ao CARREGAR a lista (owned by RentalService). */
  protected readonly error = computed(() => this.source().error());
  /**
   * Falha de uma AÇÃO da lista (iniciar / cancelar / excluir). Banner inline —
   * o interceptor não toasta 4xx e `messageFor()` reivindica o erro.
   */
  protected readonly actionError = signal<string | null>(null);
  protected readonly page = computed(() => this.source().page());
  protected readonly size = computed(() => this.source().size());
  protected readonly total = computed(() => this.source().total());

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly drivers = signal<DriverListItem[]>([]);

  protected readonly vehiclesById = computed(() => {
    const map = new Map<string, VehicleListItem>();
    for (const v of this.vehicles()) map.set(v.id, v);
    return map;
  });

  protected readonly driversById = computed(() => {
    const map = new Map<string, DriverListItem>();
    for (const d of this.drivers()) map.set(d.id, d);
    return map;
  });

  protected readonly statusFilter = signal<RentalStatus | ''>('');
  protected readonly vehicleFilter = signal<string>('');
  protected readonly driverFilter = signal<string>('');
  protected readonly fromFilter = signal<string>('');
  protected readonly toFilter = signal<string>('');
  protected readonly pageSize = signal(20);

  /** Draft signals — bound to inputs inside the filters sheet on mobile.
   *  Only committed to the "active" filter signals on Apply, so the mobile
   *  user can tweak values without triggering reloads on every keystroke. */
  protected readonly draftStatus = signal<RentalStatus | ''>('');
  protected readonly draftVehicle = signal<string>('');
  protected readonly draftDriver = signal<string>('');
  protected readonly draftFrom = signal<string>('');
  protected readonly draftTo = signal<string>('');

  /** Whether the mobile filters sheet is open. */
  protected readonly filtersOpen = signal(false);

  /** Count of active non-empty filters (excluding status chips, which are
   *  always visible above). Drives the "Filtros" button badge. */
  protected readonly activeFilterCount = computed(() => {
    let n = 0;
    if (this.vehicleFilter()) n++;
    if (this.driverFilter()) n++;
    if (this.fromFilter() || this.toFilter()) n++;
    return n;
  });

  /** Visual novo: os números da empresa (cartões e abas). Só carrega com a chave ligada. */
  protected readonly totals = new ListTotals<RentalTotal>();
  protected readonly kpis = computed(() => rentalKpis((key) => this.totals.of(key)));
  protected readonly noun = ['aluguel', 'aluguéis'] as const;
  protected readonly tab = computed<RentalTab>(() =>
    this.overdueFilter() ? 'OVERDUE' : (this.due.tab() ?? this.statusFilter()),
  );
  protected readonly tabs = computed(() =>
    tabsWithCounts(
      rentalTabs(this.due.enabled()),
      (key) => (isDueTab(key) ? this.due.count(key) : this.totals.of(key)),
      this.activeFilterCount() === 0,
    ),
  );
  protected readonly periodKey = computed(() => periodKeyOf(this.fromFilter(), this.toFilter()));
  protected readonly periods = computed(() => periodOptions(this.fromFilter(), this.toFilter()));
  /** O período tem o próprio controle ao lado do botão; aqui contam os da folha. */
  protected readonly sheetFilterCount = computed(
    () => (this.vehicleFilter() ? 1 : 0) + (this.driverFilter() ? 1 : 0),
  );
  protected readonly filtered = computed(() => this.activeFilterCount() > 0 || this.tab() !== '');

  // Confirm dialog + pending action state.
  protected readonly pendingAction = signal<RentalAction | null>(null);
  protected readonly pendingRental = signal<RentalListItemDto | null>(null);
  protected readonly actionBusy = signal(false);
  /**
   * Opt-in destrutivo de cancelar/excluir: apaga também no Asaas as cobranças
   * vencidas e não pagas. Reaberto sempre desmarcado (`askAction`).
   */
  protected readonly removeOverdueCharges = signal(false);
  /**
   * Sessão de suporte ("Ver como"), lida do claim `impersonation` do token ANTES de qualquer papel:
   * o token de impersonação não tem claim `role` e o papel derivado dele é `IMPERSONATED_ROLE`
   * (OWNER), então um teste por papel trataria o suporte como dono. Nela a cobrança vencida é
   * prova da dívida (409 `OVERDUE_CHARGE_IS_PROOF`): o opt-in "apagar também as vencidas" some e o
   * pedido sai sempre com `false`. Lido uma vez, como `isDriver`: trocar de sessão sai desta tela.
   */
  private readonly supportSession = isImpersonationToken(this.session.getToken());

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  protected readonly dialogOpen = computed(() => this.pendingAction() !== null);

  private readonly firstName = computed(() => {
    const r = this.pendingRental();
    const name = r && (r.driverName ?? this.driversById().get(r.driverId)?.name);
    return formatPersonName(name).split(' ')[0];
  });

  protected readonly dialogTitle = computed(() => {
    switch (this.pendingAction()) {
      case 'activate':
        return 'Iniciar aluguel';
      case 'cancel':
        return 'Cancelar aluguel';
      case 'delete':
        return this.ui.on() && this.firstName() ? `Excluir o aluguel de ${this.firstName()}?` : 'Excluir aluguel';
      default:
        return '';
    }
  });

  protected readonly dialogMessage = computed(() => actionMessage(this.pendingAction(), this.ui.on()));
  protected readonly dialogVariant = computed(() => actionVariant(this.pendingAction()));

  /**
   * Label do opt-in de cobranças vencidas. Vazio em `activate` — lá o
   * ConfirmDialog não renderiza checkbox nenhum.
   */
  protected readonly dialogOptionLabel = computed(() => {
    const action = this.pendingAction();
    return (action === 'cancel' || action === 'delete') && !this.supportSession
      ? 'Apagar também as cobranças vencidas e não pagas'
      : '';
  });

  protected readonly dialogOptionHint = computed(() =>
    this.dialogOptionLabel() ? 'Elas somem do Asaas e deixam de ser cobráveis por lá.' : '',
  );

  protected readonly dialogConfirmLabel = computed(() => actionLabel(this.pendingAction()));

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: () => this.readAddress(),
    filters: () => this.addressFilters(),
    loadTotals: () => this.loadTotals(),
    request: (page) => {
      const { status, emAtraso, vehicleId, driverId, from, to } = this.addressFilters();
      if (this.due.tab()) return this.due.list({ vehicleId, driverId, from, to, page });
      return this.rentalService.list({
        status: status || undefined,
        vehicleId: vehicleId || undefined,
        driverId: driverId || undefined,
        from: from || undefined,
        to: to || undefined,
        overdueCharges: emAtraso || undefined,
        page,
        size: this.pageSize(),
      });
    },
  });

  private addressFilters() {
    return {
      status: this.statusFilter(),
      vehicleId: this.vehicleFilter(),
      driverId: this.driverFilter(),
      from: this.fromFilter(),
      to: this.toFilter(),
      emAtraso: this.overdueFilter(),
      vencem: this.due.address(),
    };
  }

  private readonly removalPage: RemovalPage = {
    done: () => {
      this.reload(this.page());
      this.loadTotals();
    },
    failed: (message) => this.actionError.set(message),
  };

  ngOnInit(): void {
    this.life.onDestroy(() => this.removal.leave(this.removalPage));
    // Cada cadastro só para quem o vê: o servidor nega ao motorista e a quem da equipe não tem a área.
    if (this.access.canSee('VEHICLES')) {
      // Só para os seletores e os nomes: fora do estado das listas de Veículos e de Motoristas.
      // A foto do carro é do visual novo: hoje a lista não a mostra.
      everyVehicle(this.vehiclesService, { sort: 'plate_asc', ...(this.ui.on() && { includePhoto: true }) })
        .pipe(takeUntilDestroyed(this.life))
        .subscribe({
          next: (res) => this.vehicles.set(res.content ?? []),
          error: () => this.vehicles.set([]),
        });
    }
    if (this.access.canSee('DRIVERS')) {
      everyDriver(this.driverService, { sort: 'name_asc' })
        .pipe(takeUntilDestroyed(this.life))
        .subscribe({
          next: (res) => this.drivers.set(res.content ?? []),
          error: () => this.drivers.set([]),
        });
    }
    this.life.onDestroy(() => {
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
    });
    this.readAddress();
    this.list.start();
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.life))
      .subscribe(() => this.followAddress());
  }

  /** O sino abre outra aba com a página já na tela: só o endereço muda. O que esta página grava já é igual. */
  private followAddress(): void {
    if (!this.ui.on()) return;
    const before = JSON.stringify(this.addressFilters());
    this.readAddress();
    const moved = JSON.stringify(this.addressFilters()) !== before || this.list.pageMoved();
    if (moved) this.list.start();
  }

  /** Hydrate filters from URL so shared links restore state. */
  private readAddress(): void {
    const qp = this.route.snapshot.queryParamMap;
    const status = (qp.get('status') as RentalStatus | null) ?? '';
    this.statusFilter.set(status);
    this.vehicleFilter.set(qp.get('vehicleId') ?? '');
    this.driverFilter.set(qp.get('driverId') ?? '');
    this.fromFilter.set(qp.get('from') ?? '');
    this.toFilter.set(qp.get('to') ?? '');
    this.overdueFilter.set(qp.get('emAtraso') === 'true');
    this.due.readAddress(this.overdueFilter() ? null : qp.get('vencem'));
    // Nas abas o atraso, o vencimento e o status são uma escolha só.
    if (this.ui.on() && (this.overdueFilter() || this.due.tab())) this.statusFilter.set('');
    this.syncDraftFromActive();
  }

  /** Quem não alcança o resumo da empresa (403) fica sem cartões nem contagens. */
  private loadTotals(): void {
    this.due.refresh();
    if (!this.ui.on() || !this.access.canSee('REPORTS')) return;
    this.totals.load(rentalTotalSources(this.injector.get(DashboardService)));
  }

  protected onTab(tab: RentalTab): void {
    const due = isDueTab(tab) ? tab : null;
    this.overdueFilter.set(tab === 'OVERDUE');
    this.due.tab.set(due);
    this.setStatus(tab === 'OVERDUE' || due ? '' : (tab as RentalStatus | ''));
  }

  /** Devolve a opção que o campo deve mostrar: "Escolher datas" abre a folha e não muda nada. */
  protected onPeriod(value: string): RentalPeriodKey {
    if (value === 'custom') {
      this.openFilters();
      return this.periodKey();
    }
    const range = periodRange(value as RentalPeriodKey);
    this.fromFilter.set(range.from);
    this.toFilter.set(range.to);
    this.reload(0);
    return this.periodKey();
  }

  protected resetFilters(): void {
    this.clearFilters();
    this.draftStatus.set('');
    this.overdueFilter.set(false);
    this.due.tab.set(null);
    this.applyFilters();
  }

  protected clearOverdueFilter(): void {
    this.overdueFilter.set(false);
    this.syncUrl();
    this.reload(0);
  }

  protected setStatus(status: RentalStatus | ''): void {
    this.statusFilter.set(status);
    this.syncUrl();
    this.reload(0);
  }

  // -------------------------------------------------------- filter handling

  protected openFilters(): void {
    this.syncDraftFromActive();
    this.filtersOpen.set(true);
  }

  protected closeFilters(): void {
    this.filtersOpen.set(false);
  }

  protected clearFilters(): void {
    // Clears draft state — user still has to press Apply to commit.
    // No visual novo o status é a aba, fora da folha: limpar a folha não mexe nela.
    if (!this.ui.on()) this.draftStatus.set('');
    this.draftVehicle.set('');
    this.draftDriver.set('');
    this.draftFrom.set('');
    this.draftTo.set('');
  }

  protected applyFilters(): void {
    this.statusFilter.set(this.draftStatus());
    this.vehicleFilter.set(this.draftVehicle());
    this.driverFilter.set(this.draftDriver());
    this.fromFilter.set(this.draftFrom());
    this.toFilter.set(this.draftTo());
    // A folha fecha sozinha (com animação) e avisa no `closed` → `closeFilters()`.
    this.syncUrl();
    this.reload(0);
  }

  /**
   * Desktop inline change — writes straight to the active signals (skipping
   * the draft indirection) and debounces the reload so the user isn't hit
   * with a flood of requests while typing dates or switching selects.
   */
  protected onDesktopFilterChange(field: 'vehicle' | 'driver' | 'from' | 'to',
                                  value: string): void {
    switch (field) {
      case 'vehicle': this.vehicleFilter.set(value); break;
      case 'driver': this.driverFilter.set(value); break;
      case 'from': this.fromFilter.set(value); break;
      case 'to': this.toFilter.set(value); break;
    }
    this.syncUrl();
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.reload(0), 300);
  }

  private syncDraftFromActive(): void {
    this.draftStatus.set(this.statusFilter());
    this.draftVehicle.set(this.vehicleFilter());
    this.draftDriver.set(this.driverFilter());
    this.draftFrom.set(this.fromFilter());
    this.draftTo.set(this.toFilter());
  }

  private syncUrl(): void {
    if (this.ui.on()) return; // `ListLoad` grava filtros e página juntos.
    const queryParams = {
      status: this.statusFilter() || null,
      vehicleId: this.vehicleFilter() || null,
      driverId: this.driverFilter() || null,
      from: this.fromFilter() || null,
      to: this.toFilter() || null,
      emAtraso: this.overdueFilter() ? 'true' : null,
    };
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected reload(page: number): void {
    this.list.reload(page);
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  // ---------------------------------------------------------------- actions

  protected askAction(action: RentalAction, r: RentalListItemDto, ev?: Event): void {
    ev?.stopPropagation();
    this.removeOverdueCharges.set(false);
    this.pendingAction.set(action);
    this.pendingRental.set(r);
  }

  /** O que vai no pedido: na sessão de suporte, sempre `false`. */
  private sendRemoveOverdue(): boolean {
    return !this.supportSession && this.removeOverdueCharges();
  }

  protected onRemoveOverdueChange(checked: boolean): void {
    this.removeOverdueCharges.set(checked);
  }

  protected cancelDialog(): void {
    if (this.actionBusy()) return;
    this.pendingAction.set(null);
    this.pendingRental.set(null);
  }

  protected confirmDialog(): void {
    const action = this.pendingAction();
    const r = this.pendingRental();
    if (!action || !r || this.actionBusy()) return;
    if (action === 'delete' && this.ui.on()) {
      this.actionError.set(null);
      this.removal.schedule({ id: r.id, removeOverdue: this.sendRemoveOverdue() }, this.removalPage);
      this.cancelDialog();
      return;
    }
    this.actionBusy.set(true);
    this.actionError.set(null);

    const onSuccess = (successMsg: string): void => {
      this.actionBusy.set(false);
      this.pendingAction.set(null);
      this.pendingRental.set(null);
      this.notifications.push('success', successMsg);
      this.reload(this.page());
      this.loadTotals();
    };
    const onError = (err: HttpErrorResponse, fallback: string): void => {
      this.actionBusy.set(false);
      this.pendingAction.set(null);
      this.pendingRental.set(null);
      this.actionError.set(this.apiErrors.messageFor(err, fallback));
    };

    switch (action) {
      case 'activate':
        this.rentalService.activate(r.id).subscribe({
          next: () => onSuccess('Aluguel iniciado.'),
          error: (err) => onError(err, 'Não foi possível iniciar o aluguel.'),
        });
        break;
      case 'cancel':
        this.rentalService
          .cancel(r.id, { removeOverdueCharges: this.sendRemoveOverdue() })
          .subscribe({
            next: () => onSuccess('Aluguel cancelado.'),
            error: (err) => onError(err, 'Não foi possível cancelar o aluguel.'),
          });
        break;
      case 'delete':
        this.rentalService.remove(r.id, this.sendRemoveOverdue()).subscribe({
          next: () => onSuccess('Aluguel excluído.'),
          error: (err) => onError(err, 'Não foi possível excluir o aluguel.'),
        });
        break;
    }
  }
}
