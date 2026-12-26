import { Observable, map, of, shareReplay } from 'rxjs';

import type { IconName } from '../../components/core/icon/icon-set';
import { type ListKpi, type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import { ownedErrors } from '../../services/http-errors.context';
import type { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import type {
  IncidentResolutionStatus,
  VehicleIncidentSummary,
} from '../../types/vehicle-incident.types';

export type IncidentTab = IncidentResolutionStatus | 'ACTIVE' | '';

/** Todas as situações de hoje, inclusive a que junta as duas não encerradas (`ACTIVE`). */
export const INCIDENT_TABS: readonly { readonly value: IncidentTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'ACTIVE', label: 'Não encerrados' },
  { value: 'OPEN', label: 'Em aberto' },
  { value: 'IN_REPAIR', label: 'Em reparo' },
  { value: 'RESOLVED', label: 'Resolvidos' },
  { value: 'WRITTEN_OFF', label: 'Perda total' },
];

export type IncidentTotal = IncidentTab | 'estimatedCents' | 'actualCents' | 'filed';

/**
 * As contagens são o total da listagem com cada situação; o dinheiro e o seguro vêm do resumo do
 * servidor. O resumo é da empresa inteira: na lista de um carro, e para quem não vê Gastos, ele não
 * é pedido, e os cartões são só as contagens (`incidentCountKpis`).
 */
export function incidentTotalSources(
  service: Pick<VehicleIncidentsService, 'query' | 'summary'>,
  vehicleId?: string,
  money = !vehicleId,
): Record<IncidentTotal, Observable<number | null>> {
  const count = (resolutionStatus: IncidentTab): Observable<number | null> =>
    service
      .query({ vehicleId, resolutionStatus, page: 0, size: 1 }, ownedErrors())
      .pipe(map((res) => res.total ?? null));
  const summary: Observable<VehicleIncidentSummary | null> = money
    ? service.summary(ownedErrors()).pipe(shareReplay({ bufferSize: 1, refCount: true }))
    : of(null);
  const read = (pick: (s: VehicleIncidentSummary) => number | null | undefined) =>
    summary.pipe(map((s) => (s ? (pick(s) ?? null) : null)));
  return {
    '': count(''),
    ACTIVE: count('ACTIVE'),
    OPEN: count('OPEN'),
    IN_REPAIR: count('IN_REPAIR'),
    RESOLVED: count('RESOLVED'),
    WRITTEN_OFF: count('WRITTEN_OFF'),
    estimatedCents: read((s) => s.openEstimatedCostCents),
    actualCents: read((s) => s.totalActualCostCents),
    filed: read((s) => s.insuranceFiledCount),
  };
}

export function incidentKpis(total: (key: IncidentTotal) => number | null): ListKpis {
  const all = total('');
  const blocks = (n: number | null) => (all !== null && all <= MAX_BLOCKS ? partsOf(n, all) : null);
  const open = total('OPEN');
  const lost = total('WRITTEN_OFF');
  const filed = total('filed');
  return [
    {
      key: 'inRepair',
      label: 'Em reparo',
      icon: 'alert',
      value: total('IN_REPAIR'),
      detail: open === null ? null : open === 0 ? 'Nenhum em aberto' : `Mais ${open} em aberto`,
      parts: blocks(total('IN_REPAIR')),
    },
    {
      key: 'resolved',
      label: 'Resolvidos',
      icon: 'check',
      value: total('RESOLVED'),
      detail: lost === null ? null : lost === 0 ? 'Sem perda total' : `Mais ${lost} com perda total`,
      parts: blocks(total('RESOLVED')),
    },
    {
      key: 'estimated',
      label: 'Estimado',
      icon: 'money',
      value: total('estimatedCents'),
      format: 'brl-cents',
      detail: 'Em aberto e em reparo',
    },
    {
      key: 'actual',
      label: 'Custo real',
      icon: 'receipt',
      value: total('actualCents'),
      format: 'brl-cents',
      detail:
        filed === null ? null : filed === 0 ? 'Nenhum seguro acionado' : `${filed} com seguro acionado`,
    },
  ];
}

/** Só as contagens: de um carro (o servidor não tem o dinheiro por carro) ou para quem não vê Gastos. */
export function incidentCountKpis(
  total: (key: IncidentTotal) => number | null,
  whose: string,
): ListKpis {
  const all = total('');
  const card = (key: string, label: string, icon: IconName, tab: IncidentTab): ListKpi => {
    const n = total(tab);
    return {
      key,
      label,
      icon,
      value: n,
      detail: n === null || all === null ? null : all === 0 ? 'Nenhum sinistro' : `De ${all} ${whose}`,
      parts: all !== null && all <= MAX_BLOCKS ? partsOf(n, all) : null,
    };
  };
  return [
    card('inRepair', 'Em reparo', 'alert', 'IN_REPAIR'),
    card('resolved', 'Resolvidos', 'check', 'RESOLVED'),
    card('open', 'Em aberto', 'clock', 'OPEN'),
    card('writtenOff', 'Perda total', 'car', 'WRITTEN_OFF'),
  ];
}
