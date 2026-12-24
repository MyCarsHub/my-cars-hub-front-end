import { computed, inject } from '@angular/core';

import { ListTotals } from '../../components/lists/list-totals';
import { DashboardService } from '../../services/dashboard.service';
import { MaintenancesService } from '../../services/maintenances.service';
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

  /** O carro dos números na tela ('' = a empresa); `undefined` = ainda não pedidos. */
  private loaded: string | undefined;

  constructor(
    private readonly car: () => string,
    private readonly today: string,
  ) {}

  readonly loading = this.totals.loading;
  readonly cards = computed(() =>
    (this.car() ? carMaintenanceKpis : maintenanceKpis)(
      (key) => this.totals.of(key),
      (key) => this.days.of(key),
      this.today,
    ),
  );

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
      id
        ? { id, summary: this.vehicles.getGerenciaSummary(id) }
        : { dashboard: spent ? this.dashboard : null },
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
