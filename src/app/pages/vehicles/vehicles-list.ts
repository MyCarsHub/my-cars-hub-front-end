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
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { DashboardService } from '../../services/dashboard.service';
import { VehiclesService } from '../../services/vehicles.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import {
  ListFilterLabel,
  ListFilterSelect,
  ListSummary,
  ListToolbar,
} from '../../components/lists/list-toolbar/list-toolbar';
import { ListLoad } from '../../components/lists/list-load';
import { ListTotals } from '../../components/lists/list-totals';
import { VehicleRecords } from './components/vehicle-records';
import { VehiclesPending } from './components/vehicles-pending';
import { OpenRentals } from '../rentals/open-rentals';
import { RentalService } from '../rentals/rental.service';
import { FLEET_TABS, type FleetFigure, fleetKpis, fleetTotalSources } from './vehicle-list-kpis';
import {
  VEHICLE_SORT_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
  VehicleFilters,
  VehicleListItem,
  VehicleStatus,
  VehicleType,
} from '../../types/vehicle.types';
import {
  VEHICLE_STATUS_FILTER_OPTIONS,
  vehicleStatusMeta,
} from '../../utils/status-maps';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';

const TYPE_OPTIONS: Array<{ value: VehicleType | ''; label: string }> = [
  { value: '', label: 'Todos' },
  ...VEHICLE_TYPE_OPTIONS.map((o) => ({ value: o.value as VehicleType, label: o.label })),
];

@Component({
  selector: 'app-vehicles-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    VehicleRecords,
    VehiclesPending,
    ListCreate,
    ListKpiCards,
    ListFilterLabel,
    ListFilterSelect,
    ListSummary,
    ListToolbar,
    AlertBanner,
  ],
  templateUrl: './vehicles-list.html',
})
export class VehiclesList implements OnInit {
  private readonly vehiclesService = inject(VehiclesService);
  protected readonly ui = inject(UiNext);
  protected readonly access = inject(AccessService);
  private readonly life = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly notify = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);

  protected readonly typeOptions = TYPE_OPTIONS;
  protected readonly statusOptions = VEHICLE_STATUS_FILTER_OPTIONS;
  protected readonly sortOptions = VEHICLE_SORT_OPTIONS;

  protected readonly items = this.vehiclesService.items;
  protected readonly loading = this.vehiclesService.loading;
  protected readonly error = this.vehiclesService.error;
  protected readonly page = this.vehiclesService.page;
  protected readonly size = this.vehiclesService.size;
  protected readonly total = this.vehiclesService.total;

  protected readonly search = signal('');
  protected readonly typeFilter = signal<VehicleType | ''>('');
  protected readonly statusFilter = signal<VehicleStatus | ''>('');
  /**
   * Recorte de VENDIDOS (FEAT-0072). `false` = listagem operacional, que é a
   * do dia a dia e não mostra carro que saiu da frota; `true` = só os
   * vendidos, para consulta/histórico. Não é um `VehicleStatus`: venda e
   * status são eixos independentes (um vendido guarda o último status).
   */
  protected readonly soldFilter = signal(false);
  protected readonly sort = signal<VehicleFilters['sort']>('plate_asc');

  /**
   * Detran passo 1 — quantos carros da frota atual estão sem RENAVAM, UF ou documento do
   * dono (`null` = ainda não se sabe; o aviso não aparece). Vem do `total` do recorte
   * `missingDetranData=true`, lido à parte da página na tela.
   */
  protected readonly missingDetranCount = signal<number | null>(null);
  /**
   * "Ver só esses": a lista mostra só os carros com dado faltando. Não entra no contador
   * de "Filtros": o próprio aviso, visível, diz que o recorte está ligado.
   */
  protected readonly onlyMissingDetran = signal(false);

  /** O aviso some quando todos têm os dados e no modo Vendidos (vendido não é consultado). */
  protected readonly showDetranBanner = computed(() => {
    const count = this.missingDetranCount();
    return !this.soldFilter() && count !== null && count > 0;
  });

  /** Visual novo: os números da frota (cartões e abas). Só carrega com a chave ligada. */
  protected readonly totals = new ListTotals<FleetFigure>();
  /** Visual novo: com quem está cada carro. */
  protected readonly holders = new OpenRentals();
  protected readonly kpis = computed(() => fleetKpis((key) => this.totals.of(key)));
  protected readonly noun = ['veículo', 'veículos'] as const;

  private readonly otherFilters = computed(
    () =>
      this.search().trim() !== '' ||
      this.typeFilter() !== '' ||
      this.soldFilter() ||
      this.onlyMissingDetran(),
  );
  protected readonly filtered = computed(() => this.otherFilters() || this.statusFilter() !== '');
  /** Só o modo Vendidos ligado: lista vazia quer dizer que nada foi vendido, não que nada casou. */
  protected readonly onlySold = computed(
    () => this.soldFilter() && !this.search().trim() && !this.typeFilter(),
  );
  /** Vendido não tem status operacional: as abas saem, como hoje o select fica desativado. */
  protected readonly tabs = computed(() =>
    this.soldFilter()
      ? null
      : tabsWithCounts(FLEET_TABS, (key) => this.totals.of(key), !this.otherFilters()),
  );
  protected readonly pageSize = signal(20);

  /**
   * FIX-0284 — painel de filtros recolhido por padrão NO MOBILE.
   *
   * Medido em produção (375x658): os cinco controles + "Limpar filtros"
   * empurravam o primeiro card para y=583 de 658px úteis, ou seja, quem abre a
   * lista no celular vê filtros e nenhum veículo. Recolhido, ficam visíveis só
   * a busca e o botão "Filtros" — o resto entra atrás deste toggle.
   *
   * O toggle é `sm:hidden` e os controles voltam com `sm:block`/`sm:flex`, então
   * em >= 640px NADA muda: o grid continua inteiro na tela.
   */
  protected readonly filtersOpen = signal(false);

  /**
   * Contador exibido no botão ("Filtros · 2").
   *
   * Conta SÓ o que encurta a lista e está escondido no painel: tipo, status e
   * frota (vendidos). Ordenação fica de fora de propósito — ela REORDENA, nunca
   * remove linha nenhuma; contar `sort` faria "Filtros · 1" significar "nada está
   * filtrando", que é exatamente o ruído que este contador existe para eliminar.
   * A busca também não entra: continua visível na tela, somar um filtro que o
   * usuário está lendo inflaria o número. Sem esse contador o painel recolhido
   * esconderia o motivo de a lista estar curta, que é o defeito de percepção que
   * originou o FIX.
   */
  protected readonly activeFiltersCount = computed(() => {
    let count = 0;
    if (this.typeFilter()) count++;
    if (this.statusFilter()) count++;
    if (this.soldFilter()) count++;
    return count;
  });

  /**
   * Nome acessível do toggle: o ponto médio do rótulo visual é lido como silêncio
   * pelo leitor de tela e o número ficaria sem unidade ("Filtros dois").
   */
  protected readonly filtersButtonLabel = computed(() => {
    const n = this.activeFiltersCount();
    return n > 0 ? `Filtros, ${n} ativo${n > 1 ? 's' : ''}` : 'Filtros';
  });

  /** Quantos cards o skeleton desenha enquanto a primeira página não chega. */
  protected readonly skeletonSlots = [0, 1, 2, 3];

  protected readonly deletingVehicle = signal<VehicleListItem | null>(null);
  protected readonly deleting = signal(false);
  protected readonly transitioningId = signal<string | null>(null);

  /**
   * Falha de uma OPERAÇÃO da lista (remover, transição de status). Banner inline,
   * nunca toast: o interceptor não toasta 4xx e `messageFor()` reivindica o erro.
   * A falha de CARREGAMENTO fica em `error()`, que vem do `VehiclesService`.
   */
  protected readonly actionError = signal<string | null>(null);

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  /** Texto do diálogo destrutivo: identifica o veículo e avisa que é irreversível. */
  protected readonly deleteMessage = computed(() => {
    const vehicle = this.deletingVehicle();
    if (!vehicle) return '';
    return (
      `Tem certeza que deseja remover o veículo «${this.formatPlate(vehicle.plate)}» ` +
      `(${formatVehicleLabel(vehicle.brand, vehicle.model)})? Esta ação não pode ser desfeita.`
    );
  });

  protected readonly loads = signal(0);
  private readonly list = new ListLoad({
    page: this.page,
    // Voltar do detalhe encontra os mesmos filtros e a mesma página.
    readFilters: (url) => {
      const values = <T extends string>(options: readonly { value: T }[]): T[] =>
        options.map((o) => o.value);
      this.search.set(url.text('busca'));
      this.typeFilter.set(url.oneOf('tipo', values(this.typeOptions), ''));
      this.soldFilter.set(url.flag('vendidos'));
      if (!this.soldFilter()) {
        this.statusFilter.set(url.oneOf('status', values(this.statusOptions), ''));
        this.onlyMissingDetran.set(url.flag('pendentes'));
      }
      this.sort.set(url.oneOf('ordem', values(this.sortOptions), 'plate_asc'));
    },
    filters: () => {
      const sort = this.sort() ?? '';
      return {
        busca: this.search().trim(),
        tipo: this.typeFilter(),
        status: this.statusFilter(),
        vendidos: this.soldFilter(),
        pendentes: this.onlyMissingDetran(),
        ordem: sort === 'plate_asc' ? '' : sort,
      };
    },
    loadTotals: () => this.loadTotals(),
    request: (page) => {
      this.actionError.set(null);
      return this.vehiclesService.list({
        q: this.search().trim() || undefined,
        type: this.typeFilter() || undefined,
        status: this.statusFilter() || undefined,
        // Ausente na operação; `true` só quando o operador pede os vendidos.
        sold: this.soldFilter() || undefined,
        missingDetranData: this.onlyMissingDetran() || undefined,
        sort: this.sort(),
        page,
        size: this.pageSize(),
        // Só ESTA tela pede a miniatura; pickers que reusam o endpoint não pagam
        // as assinaturas de foto.
        includePhoto: true,
      });
    },
    answered: () => this.loads.update((n) => n + 1),
    // `VehiclesService` já expõe a mensagem em `error()` (banner inline);
    // aqui só reivindicamos o erro pra o safety net do interceptor não toastar.
    failed: (err) => this.apiErrors.claim(err as HttpErrorResponse),
  });

  ngOnInit(): void {
    this.list.start();
    this.loadMissingDetranCount();
  }

  /** O painel e os aluguéis só para quem os vê: o servidor nega, e a página não precisa deles. */
  private loadTotals(): void {
    if (!this.ui.on()) return;
    const dashboard = this.access.canSee('REPORTS') ? this.injector.get(DashboardService) : null;
    this.totals.load(fleetTotalSources(this.vehiclesService, dashboard));
    if (this.access.canSee('RENTALS')) this.holders.load(this.injector.get(RentalService));
  }

  /** "Ver só esses" ↔ "Mostrar todos". */
  protected toggleOnlyMissingDetran(): void {
    this.onlyMissingDetran.update((on) => !on);
    this.reload(0);
  }

  /** Falha é silenciosa: sem a contagem o aviso só não aparece, a lista segue. */
  private loadMissingDetranCount(): void {
    // O aviso pede para completar o cadastro: não é para quem só vê os carros.
    if (!this.access.canChange('VEHICLES')) return;
    this.vehiclesService.countMissingDetranData().pipe(takeUntilDestroyed(this.life)).subscribe({
      next: (count) => {
        this.missingDetranCount.set(count);
        // Recorte ligado e nada mais faltando: volta à lista inteira em vez de uma vazia.
        if (count === 0 && this.onlyMissingDetran()) {
          this.onlyMissingDetran.set(false);
          this.reload(0);
        }
      },
      error: (err: HttpErrorResponse) => this.apiErrors.claim(err),
    });
  }

  protected onSearchSubmit(): void {
    this.reload(0);
  }

  protected onFilterChange(): void {
    this.reload(0);
  }

  /** FIX-0284 — abre/fecha o painel de filtros no mobile. */
  protected toggleFilters(): void {
    this.filtersOpen.update((open) => !open);
  }

  /**
   * Troca de modo Frota atual ↔ Vendidos (FIX-0264). Os filtros compõem por
   * AND e um vendido guarda o último status operacional — entrar no modo
   * Vendidos com um status ativo devolveria lista vazia sem explicação. Por
   * isso o status volta a "todos" aqui e o select fica desabilitado no
   * template enquanto o modo Vendidos estiver ativo.
   */
  protected onSoldFilterChange(sold: boolean): void {
    this.soldFilter.set(sold);
    if (sold) this.statusFilter.set('');
    // Vendido não é consultado (o back também o tira do recorte): no modo Vendidos o
    // "Ver só esses" ligado devolveria lista vazia sem explicação.
    if (sold) this.onlyMissingDetran.set(false);
    this.reload(0);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.typeFilter.set('');
    this.statusFilter.set('');
    this.soldFilter.set(false);
    this.onlyMissingDetran.set(false);
    this.sort.set('plate_asc');
    this.reload(0);
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  /** «Tentar novamente» do erro de carga: a MESMA página, com os MESMOS filtros. */
  protected retry(): void {
    this.list.retry();
  }

  protected reload(page: number): void {
    this.list.reload(page);
  }

  protected statusLabel(status: VehicleStatus): string {
    return vehicleStatusMeta(status).label;
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  protected askDelete(vehicle: VehicleListItem, event?: Event): void {
    event?.stopPropagation();
    this.deletingVehicle.set(vehicle);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deletingVehicle.set(null);
  }

  protected confirmDelete(): void {
    const vehicle = this.deletingVehicle();
    if (!vehicle) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.vehiclesService.remove(vehicle.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deletingVehicle.set(null);
        this.notify.success(`Veículo «${this.formatPlate(vehicle.plate)}» removido.`);
        this.reload(this.page());
        this.loadTotals();
        this.loadMissingDetranCount();
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deletingVehicle.set(null);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível remover o veículo.'),
        );
      },
    });
  }

  protected transitionStatus(
    vehicle: VehicleListItem,
    target: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE',
    event?: Event,
  ): void {
    event?.stopPropagation();
    if (this.transitioningId() === vehicle.id) return;
    this.actionError.set(null);
    this.transitioningId.set(vehicle.id);
    this.vehiclesService.updateStatus(vehicle.id, target).subscribe({
      next: (v) => {
        this.transitioningId.set(null);
        this.loadTotals();
        this.notify.success(
          `Status do veículo «${this.formatPlate(vehicle.plate)}» atualizado para ${this.statusLabel(v.status)}.`,
        );
      },
      error: (err: HttpErrorResponse) => {
        this.transitioningId.set(null);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível alterar o status.'),
        );
      },
    });
  }
}
