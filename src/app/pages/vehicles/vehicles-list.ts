import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { VehiclesService } from '../../services/vehicles.service';
import { NotificationService } from '../../services/notification.service';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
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
  licensingBadge,
  vehicleStatusMeta,
} from '../../utils/status-maps';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';

const TYPE_OPTIONS: Array<{ value: VehicleType | ''; label: string }> = [
  { value: '', label: 'Todos' },
  ...VEHICLE_TYPE_OPTIONS.map((o) => ({ value: o.value as VehicleType, label: o.label })),
];

@Component({
  selector: 'app-vehicles-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleLabelPipe,
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    ActionsMenu,
    AlertBanner,
  ],
  templateUrl: './vehicles-list.html',
})
export class VehiclesList implements OnInit {
  private readonly vehiclesService = inject(VehiclesService);
  private readonly router = inject(Router);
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

  protected readonly detranBannerLead = computed(() => {
    const n = this.missingDetranCount() ?? 0;
    return n === 1 ? '1 carro sem RENAVAM ou UF:' : `${n} carros sem RENAVAM ou UF:`;
  });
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

  /**
   * URLs de miniatura que falharam ao carregar (assinatura vencida, objeto
   * sumido). O card cai no placeholder em vez de mostrar um quadro quebrado.
   *
   * A chave é a URL, NUNCA o veículo. A falha é da assinatura, e não do carro: a
   * lista fica retida no serviço, então voltar à tela pinta URLs já vencidas
   * enquanto a recarga não responde. Com a chave no id, o erro dessa URL velha
   * apagava também a URL nova que vinha a caminho, e uma foto gravada sumia até
   * a carga seguinte. A URL nova nunca está neste conjunto.
   */
  private readonly brokenPhotos = signal<ReadonlySet<string>>(new Set());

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

  ngOnInit(): void {
    this.reload(0);
    this.loadMissingDetranCount();
  }

  /** "Ver só esses" ↔ "Mostrar todos". */
  protected toggleOnlyMissingDetran(): void {
    this.onlyMissingDetran.update((on) => !on);
    this.reload(0);
  }

  /** Falha é silenciosa: sem a contagem o aviso só não aparece, a lista segue. */
  private loadMissingDetranCount(): void {
    this.vehiclesService.countMissingDetranData().subscribe({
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
    this.reload(this.page());
  }

  protected photoFor(vehicle: VehicleListItem): string | null {
    const url = vehicle.photoUrl ?? null;
    return url && !this.brokenPhotos().has(url) ? url : null;
  }

  protected onPhotoError(url: string): void {
    this.brokenPhotos.update((current) => new Set(current).add(url));
  }

  private reload(page: number): void {
    this.actionError.set(null);
    this.vehiclesService
      .list({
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
      })
      .subscribe({
        // Só agora: zerar antes da resposta devolveria à tela, por um instante,
        // as URLs vencidas que já tinham falhado.
        next: () => this.brokenPhotos.set(new Set()),
        // `VehiclesService` já expõe a mensagem em `error()` (banner inline);
        // aqui só reivindicamos o erro pra o safety net do interceptor não toastar.
        error: (err: HttpErrorResponse) => this.apiErrors.claim(err),
      });
  }

  protected statusLabel(status: VehicleStatus): string {
    return vehicleStatusMeta(status).label;
  }

  protected statusChip(status: VehicleStatus): string {
    return vehicleStatusMeta(status).chip;
  }

  protected typeLabel(type: VehicleType): string {
    return VEHICLE_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
  }

  protected typeChip(type: VehicleType): string {
    return type === 'CAR'
      ? 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
      : 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200';
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
  }

  protected licensingDaysLeft(iso: string | null): number | null {
    if (!iso) return null;
    const expiry = new Date(iso + 'T00:00:00').getTime();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.round((expiry - startOfToday) / 86400000);
  }

  /**
   * Chip "Falta dado para consultar". Vendido nunca acende: o back já devolve `false`
   * (rodada 2 do back) e a guarda aqui mantém isso na janela de deploy.
   */
  protected showDetranChip(v: VehicleListItem): boolean {
    return v.missingDetranData === true && !v.sold;
  }

  protected showIpvaOverdue(v: VehicleListItem): boolean {
    if (v.ipvaStatus === 'PAID') return false;
    return v.ipvaStatus === 'OVERDUE' || v.ipvaExpired === true;
  }

  protected licensingBadge(iso: string | null): { label: string; chip: string } | null {
    if (!iso) return null;
    const badge = licensingBadge(iso);
    // list only surfaces alertful states (overdue / near-due). "Em dia" is
    // covered by the plain date column, no chip needed.
    if (badge.label === 'Vencido' || badge.label.startsWith('Vence em')) {
      return badge;
    }
    return null;
  }

  protected openDetail(vehicle: VehicleListItem): void {
    this.router.navigate(['/veiculos', vehicle.id]);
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

  /**
   * Delete is disabled when the vehicle is currently RENTED — backend also
   * blocks it (409), but the tooltip surfaces the reason without a round-trip.
   */
  protected deleteDisabledReason(vehicle: VehicleListItem): string | null {
    if (vehicle.status === 'RENTED') {
      return 'Veículo está alugado. Finalize o aluguel para remover.';
    }
    return null;
  }

  protected canGoMaintenance(vehicle: VehicleListItem): boolean {
    return (
      vehicle.status === 'AVAILABLE' ||
      vehicle.status === 'INACTIVE' ||
      vehicle.status === 'SINISTRO'
    );
  }

  /**
   * Sair do Sinistro tem nome próprio e vem primeiro no ⋮ (prancha SinLista, 09/12): é a
   * pergunta que o operador vem responder. O destino é o mesmo de "Marcar disponível".
   */
  protected canRelease(vehicle: VehicleListItem): boolean {
    return vehicle.status === 'SINISTRO';
  }

  protected canGoAvailable(vehicle: VehicleListItem): boolean {
    return vehicle.status === 'MAINTENANCE' || vehicle.status === 'INACTIVE';
  }

  protected canGoInactive(vehicle: VehicleListItem): boolean {
    return (
      vehicle.status === 'AVAILABLE' ||
      vehicle.status === 'MAINTENANCE' ||
      vehicle.status === 'SINISTRO'
    );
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
