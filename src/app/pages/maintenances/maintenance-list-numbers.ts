import { computed, inject } from '@angular/core';

import type { ListKpi } from '../../components/lists/list-kpis/list-kpis';
import { ListTotals } from '../../components/lists/list-totals';
import { AccessService } from '../../services/access.service';
import { DashboardService } from '../../services/dashboard.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import {
  type MaintenanceDay,
  type MaintenanceTab,
  type MaintenanceTotal,
  carMaintenanceKpis,
  maintenanceKpis,
  maintenanceSources,
} from './maintenance-list-kpis';

/**
 * Os números da lista de manutenções no visual novo, da empresa ou do carro da lista, travado ou
 * escolhido. Só carregam com a chave ligada. Criar num contexto de injeção.
 */
export class MaintenanceListNumbers {
  private readonly ui = inject(UiNext);
  private readonly maintenances = inject(MaintenancesService);
  private readonly dashboard = inject(DashboardService);
  private readonly vehicles = inject(VehiclesService);
  private readonly totals = new ListTotals<MaintenanceTotal>();
  private readonly days = new ListTotals<MaintenanceDay, string>();

  private readonly access = inject(AccessService);
  /**
   * O gasto vem do resumo do carro ou do painel, e cada um pede a sua permissão. Sem ela ficam as
   * contagens, que são da própria listagem, também num carro só.
   */
  private readonly seesMoney = computed(() =>
    this.access.admits(this.car() ? ROUTE_ACCESS.vehicleResult : ROUTE_ACCESS.dashboard),
  );

  /** O carro dos números na tela ('' = a empresa); `undefined` = ainda não pedidos. */
  private loaded: string | undefined;

  constructor(
    private readonly car: () => string,
    private readonly today: string,
  ) {}

  readonly loading = this.totals.loading;
  readonly cards = computed((): readonly ListKpi[] => {
    const cards = (this.car() && this.seesMoney() ? carMaintenanceKpis : maintenanceKpis)(
      (key) => this.totals.of(key),
      (key) => this.days.of(key),
      this.today,
    );
    return this.seesMoney() ? cards : cards.filter(({ key }) => key !== 'spent');
  });

  count(tab: MaintenanceTab): number | null {
    return this.totals.of(tab);
  }

  /** `spent = false`: a ação não mexe no dinheiro, e o resumo do painel não é pedido de novo. */
  load(spent = true): void {
    if (!this.ui.on()) return;
    const id = this.car();
    this.loaded = id;
    const { totals, days } = maintenanceSources(
      this.maintenances,
      id && this.seesMoney()
        ? { id, summary: this.vehicles.getGerenciaSummary(id) }
        : { car: id, dashboard: spent && this.seesMoney() ? this.dashboard : null },
    );
    this.totals.load(totals);
    this.days.load(days);
  }

  /** Depois de um filtro: com outro carro (ou nenhum), os números na tela são de outra coisa. */
  follow(): void {
    if (this.loaded === undefined || this.loaded === this.car()) return;
    this.totals.clear();
    this.days.clear();
    this.load();
  }
}
