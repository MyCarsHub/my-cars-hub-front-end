import { computed, inject } from '@angular/core';

import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListTotals } from '../../components/lists/list-totals';
import { FinesService } from '../../services/fines.service';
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
  private readonly totals = new ListTotals<FineTotal>();
  private readonly days = new ListTotals<'nextDue', string>();

  /** O carro dos números na tela ('' = a empresa); `undefined` = ainda não pedidos. */
  private loaded: string | undefined;

  constructor(private readonly filters: FineListFilters) {}

  private readonly car = (): string => this.filters.vehicle();

  readonly loading = this.totals.loading;
  readonly cards = computed(() =>
    fineKpis((key) => this.totals.of(key), this.filters.activeTile(), this.days.of('nextDue'), !!this.car()),
  );
  readonly tabs = computed(() =>
    tabsWithCounts(FINE_TABS, (key) => this.totals.of(key), !this.filters.narrowed()),
  );

  load(): void {
    if (!this.ui.on()) return;
    const car = this.car();
    this.loaded = car;
    this.totals.load(
      fineTotalSources(
        this.fines,
        car ? { id: car, summary: this.vehicles.getGerenciaSummary(car) } : undefined,
      ),
    );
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
