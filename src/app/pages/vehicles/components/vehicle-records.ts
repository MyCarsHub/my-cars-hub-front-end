import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import {
  DataListMenuItem,
  type DataListMenuItemTone,
} from '../../../components/lists/data-list/data-list-menu-item';
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { VehicleLabelPipe } from '../../../pipes/vehicle-label.pipe';
import { AccessService } from '../../../services/access.service';
import { ACTION_ACCESS } from '../../../services/action-access';
import { UiNext } from '../../../services/ui-next.service';
import {
  VEHICLE_TYPE_OPTIONS,
  type VehicleListItem,
  type VehicleStatus,
  type VehicleType,
} from '../../../types/vehicle.types';
import type { RentalListItemDto } from '../../../types/rental.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { licensingBadge, vehicleStatusMeta } from '../../../utils/status-maps';

export type VehicleStatusTarget = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';

export interface VehicleStatusChange {
  readonly vehicle: VehicleListItem;
  readonly target: VehicleStatusTarget;
}

interface StatusMove {
  readonly label: string;
  readonly target: VehicleStatusTarget;
  readonly tone: DataListMenuItemTone;
}

/** Um fato da linha; `urgent` = pede ação, então lê mais forte. */
interface VehicleNote {
  readonly text: string;
  readonly urgent: boolean;
}

const typeLabel = (type: VehicleType): string =>
  VEHICLE_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;

/**
 * Os registros da lista de Veículos, nos dois visuais: hoje, os cards; no visual novo, a
 * `app-data-list` (que também traz carregando, vazio, sem resultado, erro e a paginação; no visual
 * de hoje esses estados são da página). Não decide nada: diz o que foi pedido e a página faz.
 */
@Component({
  selector: 'app-vehicle-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    RouterLink,
    StatusChip,
    VehicleLabelPipe,
    VehicleThumb,
  ],
  host: { class: 'block' },
  templateUrl: './vehicle-records.html',
})
export class VehicleRecords {
  readonly vehicles = input.required<readonly VehicleListItem[]>();
  /** O aluguel em aberto de cada carro, por id: com quem ele está, ou para quando está reservado. */
  readonly holders = input<ReadonlyMap<string, RentalListItemDto>>(new Map());
  /** O carro com uma troca de status a caminho. */
  readonly busyId = input<string | null>(null);

  /** Quantas vezes a lista chegou: cada carga dá nova chance às fotos que falharam. */
  readonly loads = input(0);

  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  /** Modo Vendidos: vazio não é convite a cadastrar. */
  readonly sold = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly statusChange = output<VehicleStatusChange>();
  readonly removed = output<VehicleListItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly router = inject(Router);
  private readonly access = inject(AccessService);
  /** Tudo no menu muda o carro (excluir também pede a área): quem só vê fica sem ele. */
  protected readonly canChange = computed(() => this.access.canChange('VEHICLES'));
  protected readonly canDelete = computed(() => this.access.meets(ACTION_ACCESS.vehicleDelete));
  protected readonly hasActions = (): boolean => this.canChange();
  /** Quem só vê não cadastra: a frase não fala como se fosse tarefa dele. */
  protected readonly emptyText = computed(() => {
    if (this.sold()) return 'Nenhum veículo vendido ainda.';
    return this.canChange()
      ? 'Você ainda não cadastrou nenhum veículo.'
      : 'Nenhum veículo cadastrado.';
  });

  protected readonly noun = ['veículo', 'veículos'] as const;
  protected readonly columns: readonly DataListColumn<VehicleListItem>[] = [
    { key: 'plate', header: 'Veículo', value: (v) => v.plate, primary: true },
    { key: 'year', header: 'Ano', value: (v) => v.yearModel, card: 'none' },
    // Sai do aluguel: sem ver aluguéis, a coluna seria só traços.
    ...(this.access.canSee('RENTALS')
      ? [
          {
            key: 'holder',
            header: 'Com quem está',
            value: (v: VehicleListItem) => this.standing(v)?.text,
            card: 'none' as const,
          },
        ]
      : []),
    {
      key: 'licensing',
      header: 'Licenciamento',
      value: (v) => v.licensingExpiration,
      card: 'none',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (v) => v.status, card: 'line' },
  ];
  protected readonly rowId = (v: VehicleListItem): string => v.id;
  protected readonly actionsLabel = (v: VehicleListItem): string =>
    `Ações do veículo ${formatPlate(v.plate)}`;
  protected readonly menuHeader = (v: VehicleListItem): DataListMenuHeader => ({
    heading: formatPlate(v.plate),
    subtitle: formatVehicleLabel(v.brand, v.model) || null,
    photo: this.photoFor(v),
  });

  /**
   * URLs de miniatura que falharam ao carregar (assinatura vencida, objeto sumido): o card cai no
   * placeholder em vez de um quadro quebrado. A chave é a URL, NUNCA o veículo: a falha é da
   * assinatura, e a lista retida no serviço pinta URLs vencidas enquanto a recarga não responde.
   * Zera quando a lista chega, não antes, para as vencidas não voltarem por um instante.
   */
  private readonly brokenPhotos = linkedSignal<number, ReadonlySet<string>>({
    source: this.loads,
    computation: () => new Set<string>(),
  });

  protected photoFor(vehicle: VehicleListItem): string | null {
    const url = vehicle.photoUrl ?? null;
    return url && !this.brokenPhotos().has(url) ? url : null;
  }

  protected onPhotoError(url: string): void {
    this.brokenPhotos.update((current) => new Set(current).add(url));
  }

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asVehicle(row: unknown): VehicleListItem {
    return row as VehicleListItem;
  }

  protected open(vehicle: VehicleListItem): void {
    void this.router.navigate(['/veiculos', vehicle.id]);
  }

  /** As trocas que o status de agora permite, na ordem do menu. */
  protected statusMoves(vehicle: VehicleListItem): StatusMove[] {
    const moves: StatusMove[] = [];
    if (this.canRelease(vehicle))
      moves.push({ label: 'Liberar para aluguel', target: 'AVAILABLE', tone: 'success' });
    if (this.canGoMaintenance(vehicle))
      moves.push({ label: 'Marcar em manutenção', target: 'MAINTENANCE', tone: 'default' });
    if (this.canGoAvailable(vehicle))
      moves.push({ label: 'Marcar disponível', target: 'AVAILABLE', tone: 'success' });
    if (this.canGoInactive(vehicle))
      moves.push({ label: 'Marcar inativo', target: 'INACTIVE', tone: 'default' });
    return moves;
  }

  protected moveFromCard(
    vehicle: VehicleListItem,
    target: VehicleStatusTarget,
    event: Event,
  ): void {
    event.stopPropagation();
    this.statusChange.emit({ vehicle, target });
  }

  protected removeFromCard(vehicle: VehicleListItem, event: Event): void {
    event.stopPropagation();
    this.removed.emit(vehicle);
  }

  protected statusLabel(status: VehicleStatus): string {
    return vehicleStatusMeta(status).label;
  }

  protected statusChip(status: VehicleStatus): string {
    return vehicleStatusMeta(status).chip;
  }

  protected typeLabel(type: VehicleType): string {
    return typeLabel(type);
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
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

  /** Só o que pede atenção (vencido ou perto); "em dia" já é a data ao lado. */
  protected licensingBadge(iso: string | null): { label: string; chip: string } | null {
    if (!iso) return null;
    const badge = licensingBadge(iso);
    return badge.label === 'Vencido' || badge.label.startsWith('Vence em') ? badge : null;
  }

  /** Visual novo: com quem o carro está, ou para quando está reservado. */
  private standing(v: VehicleListItem): { text: string; person: boolean } | null {
    const rental = v.sold ? undefined : this.holders().get(v.id);
    if (rental?.status === 'RESERVED') {
      return {
        text: `Reservado para ${this.formatDate(rental.startDate).slice(0, 5)}`,
        person: false,
      };
    }
    const name = formatPersonName(rental?.driverName);
    return name ? { text: name, person: true } : null;
  }

  /** O que trava o carro, menos o licenciamento, que na tabela tem a coluna dele. */
  private pendings(v: VehicleListItem): string[] {
    if (v.sold) return [];
    return [
      this.showIpvaOverdue(v) ? 'IPVA vencido' : '',
      this.showDetranChip(v) ? 'Dados pendentes' : '',
    ].filter(Boolean);
  }

  /** Na tabela: com quem está e, embaixo, o que o carro pede; sem ninguém, só o que ele pede. */
  protected holderLines(v: VehicleListItem): { first: string; second: string } {
    const lines = [this.standing(v)?.text ?? '', ...this.pendings(v)].filter(Boolean);
    return { first: lines[0] ?? '—', second: lines.slice(1).join(', ') };
  }

  /** No celular, um fato só ao lado do chip, o mais urgente; o resto está na página do carro. */
  protected note(v: VehicleListItem): VehicleNote | null {
    if (v.sold)
      return { text: `Último status: ${this.statusLabel(v.status).toLowerCase()}`, urgent: false };
    const day = v.licensingExpiration ? this.formatDate(v.licensingExpiration) : null;
    const badge = this.licensingBadge(v.licensingExpiration);
    const expired = badge?.label === 'Vencido' ? `Licenciamento venceu ${day}` : null;
    const soon = badge ? `Licenciamento vence em ${day?.slice(0, 5)}` : null;
    const text = expired ?? this.pendings(v)[0] ?? soon;
    if (text) return { text, urgent: true };
    const now = this.standing(v);
    if (now) return { text: now.person ? `Com ${now.text}` : now.text, urgent: false };
    return day ? { text: `Licenciado até ${day.slice(3)}`, urgent: false } : null;
  }

  /** O back também recusa (409); aqui o motivo aparece sem ir até lá. */
  protected deleteDisabledReason(vehicle: VehicleListItem): string | null {
    return vehicle.status === 'RENTED'
      ? 'Veículo está alugado. Finalize o aluguel para remover.'
      : null;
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
}
