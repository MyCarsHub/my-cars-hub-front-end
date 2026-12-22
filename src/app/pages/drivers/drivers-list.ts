import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { DriverService } from '../../services/driver.service';
import { UiNext } from '../../services/ui-next.service';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import {
  ListFilterSelect,
  ListSummary,
  ListToolbar,
} from '../../components/lists/list-toolbar/list-toolbar';
import { ListTotals } from '../../components/lists/list-totals';
import { ListUrl, pageInstead } from '../../components/lists/list-url';
import { DriverRecords } from './components/driver-records';
import {
  DRIVER_TABS,
  type DriverTab,
  driverKpis,
  driverTotalSources,
  expiringUntil,
} from './driver-list-kpis';
import {
  DriverFilters,
  DriverListItem,
  DriverStatus,
  LicenseCategory,
} from '../../types/driver.types';
import { Subscription } from 'rxjs';
import { DRIVER_STATUS_FILTER_OPTIONS } from '../../utils/status-maps';
import { formatPersonName } from '../../utils/display-format';

const STATUS_OPTIONS = DRIVER_STATUS_FILTER_OPTIONS;

const CATEGORY_OPTIONS: Array<{ value: LicenseCategory | ''; label: string }> = [
  { value: '', label: 'Todas' },
  { value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' },
  { value: 'D', label: 'D' }, { value: 'E', label: 'E' },
  { value: 'AB', label: 'AB' }, { value: 'AC', label: 'AC' },
  { value: 'AD', label: 'AD' }, { value: 'AE', label: 'AE' },
];

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Nome (A→Z)' },
  { value: 'name_desc', label: 'Nome (Z→A)' },
  { value: 'license_expiry_asc', label: 'CNH vence antes' },
  { value: 'license_expiry_desc', label: 'CNH vence depois' },
  { value: 'created_desc', label: 'Mais recentes' },
  { value: 'created_asc', label: 'Mais antigos' },
] as const;

@Component({
  selector: 'app-drivers-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    DriverRecords,
    ListCreate,
    ListKpiCards,
    ListFilterSelect,
    ListSummary,
    ListToolbar,
    AlertBanner,
  ],
  templateUrl: './drivers-list.html',
})
export class DriversList implements OnInit {
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  protected readonly ui = inject(UiNext);
  private readonly url = new ListUrl();

  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly sortOptions = SORT_OPTIONS;

  protected readonly items = this.driverService.items;
  protected readonly loading = this.driverService.loading;
  protected readonly error = this.driverService.error;
  protected readonly page = this.driverService.page;
  protected readonly size = this.driverService.size;
  protected readonly total = this.driverService.total;

  protected readonly search = signal('');
  protected readonly statusFilter = signal<DriverStatus | ''>('');
  protected readonly categoryFilter = signal<LicenseCategory | ''>('');
  protected readonly expiryBefore = signal('');
  protected readonly sort = signal<DriverFilters['sort']>('name_asc');
  protected readonly pageSize = signal(20);

  protected readonly deletingDriver = signal<DriverListItem | null>(null);
  protected readonly deleting = signal(false);

  protected readonly togglingStatusDriver = signal<DriverListItem | null>(null);
  protected readonly togglingStatus = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  /**
   * Algum filtro aplicado? A lista vazia só fala em "filtros" quando há filtro (atrito 11 do
   * mapa do onboarding, 07/12): a empresa sem motorista nenhum via "com esses filtros".
   */
  protected readonly hasFilters = computed(
    () =>
      this.search().trim() !== '' ||
      this.statusFilter() !== '' ||
      this.categoryFilter() !== '' ||
      this.expiryBefore() !== '',
  );

  /** Visual novo: a aba "CNH vencendo". A data do filtro, escolhida à mão, desliga esta. */
  private readonly expiring = signal(false);
  protected readonly tab = computed<DriverTab>(() =>
    this.expiring() ? 'EXPIRING' : this.statusFilter(),
  );
  /** Visual novo: os números da empresa (cartões e abas). Só carrega com a chave ligada. */
  protected readonly totals = new ListTotals<DriverTab>();
  protected readonly kpis = computed(() => driverKpis((key) => this.totals.of(key)));
  protected readonly noun = ['motorista', 'motoristas'] as const;
  protected readonly filtered = computed(() => this.hasFilters() || this.expiring());
  protected readonly tabs = computed(() =>
    tabsWithCounts(
      DRIVER_TABS,
      (key) => this.totals.of(key),
      !this.search().trim() && !this.categoryFilter() && !this.expiryBefore(),
    ),
  );

  ngOnInit(): void {
    if (!this.ui.on()) {
      this.reload(0);
      return;
    }
    this.readUrl();
    this.loadTotals();
    this.load(this.url.page());
  }

  protected onTab(tab: DriverTab): void {
    this.expiring.set(tab === 'EXPIRING');
    if (tab === 'EXPIRING') this.expiryBefore.set('');
    this.statusFilter.set(tab === 'EXPIRING' ? '' : tab);
    this.reload(0);
  }

  protected onExpiryDate(date: string): void {
    this.expiryBefore.set(date);
    this.expiring.set(false);
    this.reload(0);
  }

  /** Voltar do detalhe encontra os mesmos filtros e a mesma página. */
  private readUrl(): void {
    const values = <T extends string>(options: readonly { value: T }[]): T[] =>
      options.map((o) => o.value);
    this.search.set(this.url.text('busca'));
    const tab = this.url.oneOf('status', values(DRIVER_TABS), '');
    this.expiring.set(tab === 'EXPIRING');
    this.statusFilter.set(tab === 'EXPIRING' ? '' : tab);
    this.categoryFilter.set(this.url.oneOf('categoria', values(CATEGORY_OPTIONS), ''));
    const until = this.url.text('cnhAte');
    if (/^\d{4}-\d{2}-\d{2}$/.test(until) && !this.expiring()) this.expiryBefore.set(until);
    this.sort.set(this.url.oneOf('ordem', values(SORT_OPTIONS), 'name_asc'));
  }

  private writeUrl(page: number): void {
    const sort = this.sort() ?? '';
    this.url.save(
      {
        busca: this.search().trim(),
        status: this.tab(),
        categoria: this.categoryFilter(),
        cnhAte: this.expiryBefore(),
        ordem: sort === 'name_asc' ? '' : sort,
      },
      page,
    );
  }

  private loadTotals(): void {
    if (this.ui.on()) this.totals.load(driverTotalSources(this.driverService));
  }

  protected onSearchSubmit(): void {
    this.reload(0);
  }

  protected onFilterChange(): void {
    this.reload(0);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('');
    this.categoryFilter.set('');
    this.expiryBefore.set('');
    this.expiring.set(false);
    this.sort.set('name_asc');
    this.reload(0);
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  protected reload(page: number): void {
    if (this.ui.on()) this.writeUrl(page);
    this.load(page);
  }

  private request: Subscription | null = null;

  private load(page: number): void {
    // Quem troca de filtro duas vezes seguidas fica com a resposta do último, não com a que demorou.
    this.request?.unsubscribe();
    this.request = this.driverService.list({
      name: this.search().trim() || undefined,
      status: this.statusFilter() || undefined,
      licenseCategory: this.categoryFilter() || undefined,
      licenseExpiryBefore: (this.expiring() ? expiringUntil() : this.expiryBefore()) || undefined,
      sort: this.sort(),
      page,
      size: this.pageSize(),
      // `DriverService` already writes the failure into its `error` signal, which the
      // template renders as a banner — claim it so the safety net doesn't toast it too.
    }).subscribe({
      next: (res) => {
        const instead = this.ui.on() ? pageInstead(res, page) : null;
        if (instead !== null) this.reload(instead);
      },
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  protected askDelete(driver: DriverListItem, event?: Event): void {
    event?.stopPropagation();
    this.deletingDriver.set(driver);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deletingDriver.set(null);
  }

  protected confirmDelete(): void {
    const driver = this.deletingDriver();
    if (!driver) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.driverService.remove(driver.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deletingDriver.set(null);
        this.notifications.success('Motorista removido.');
        this.reload(this.page());
        this.loadTotals();
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.deletingDriver.set(null);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível excluir o motorista.'),
        );
      },
    });
  }

  protected canToggleStatus(driver: DriverListItem): boolean {
    return driver.status !== 'WORKING';
  }

  protected askToggleStatus(driver: DriverListItem, event?: Event): void {
    event?.stopPropagation();
    if (!this.canToggleStatus(driver)) return;
    this.togglingStatusDriver.set(driver);
  }

  protected cancelToggleStatus(): void {
    if (this.togglingStatus()) return;
    this.togglingStatusDriver.set(null);
  }

  protected confirmToggleStatus(): void {
    const driver = this.togglingStatusDriver();
    if (!driver) return;
    const next: DriverStatus = driver.status === 'SUSPENDED' ? 'AVAILABLE' : 'SUSPENDED';
    this.actionError.set(null);
    this.togglingStatus.set(true);
    this.driverService.changeStatus(driver.id, next).subscribe({
      next: () => {
        this.togglingStatus.set(false);
        this.togglingStatusDriver.set(null);
        this.loadTotals();
        this.notifications.success(
          next === 'SUSPENDED' ? 'Motorista suspenso.' : 'Motorista reativado.',
        );
      },
      error: (err: unknown) => {
        this.togglingStatus.set(false);
        this.togglingStatusDriver.set(null);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível alterar o status do motorista.'),
        );
      },
    });
  }

  protected toggleConfirmMessage(): string {
    const driver = this.togglingStatusDriver();
    if (!driver) return '';
    if (driver.status === 'SUSPENDED') {
      return `Reativar «${formatPersonName(driver.name)}»? O motorista voltará a ficar disponível para novos aluguéis.`;
    }
    return `Suspender «${formatPersonName(driver.name)}»? O motorista ficará bloqueado para novos aluguéis até ser reativado.`;
  }
}
