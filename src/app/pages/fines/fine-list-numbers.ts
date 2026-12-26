import { computed, inject } from '@angular/core';

import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListTotals } from '../../components/lists/list-totals';
import { AccessService } from '../../services/access.service';
import { FinesService } from '../../services/fines.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { FineListFilters } from './fine-list-filters';
import { FINE_TABS, type FineTotal, fineKpis, fineTotalSources, nextDueSource } from './fine-list-kpis';

/**
 * Os números da lista de multas no visual novo: os quatro cartões e as contagens das abas, da
 * empresa ou do carro da lista, travado ou escolhido. Só carregam com a chave ligada. Criar num contexto de injeção.
 */
export class FineListNumbers {
  private readonly ui = inject(UiNext);
  private readonly fines = inject(FinesService);
  private readonly vehicles = inject(VehiclesService);
  private readonly access = inject(AccessService);
  private readonly totals = new ListTotals<FineTotal>();
  private readonly days = new ListTotals<'nextDue', string>();

  /** O carro dos números na tela ('' = a empresa); `undefined` = ainda não pedidos. */
  private loaded: string | undefined;

  constructor(private readonly filters: FineListFilters) {}

  private readonly car = (): string => this.filters.vehicle();
  /** O resumo do carro traz receita e custo: só quem vê o resultado dele pode pedir. */
  private readonly seesResult = (): boolean => this.access.admits(ROUTE_ACCESS.vehicleResult);

  readonly loading = this.totals.loading;
  readonly cards = computed(() => {
    const car = !!this.car();
    const nextDue = this.days.of('nextDue');
    const onlyCounts = car && !this.seesResult();
    return fineKpis((key) => this.totals.of(key), this.filters.activeTile(), nextDue, car, onlyCounts);
  });
  readonly tabs = computed(() =>
    tabsWithCounts(FINE_TABS, (key) => this.totals.of(key), !this.filters.narrowed()),
  );

  load(): void {
    if (!this.ui.on()) return;
    const car = this.car();
    this.loaded = car;
    const summary = car && this.seesResult() ? this.vehicles.getGerenciaSummary(car) : null;
    this.totals.load(fineTotalSources(this.fines, car ? { id: car, summary } : undefined));
    this.days.load({ nextDue: nextDueSource(this.fines, car || undefined) });
  }

  /** Depois de um filtro: com outro carro (ou nenhum), os números na tela são de outra coisa. */
  follow(): void {
    if (this.loaded === undefined || this.loaded === this.car()) return;
    this.totals.clear();
    this.days.clear();
    this.load();
  }
}
