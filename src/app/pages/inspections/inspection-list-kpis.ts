import { Observable, map, shareReplay } from 'rxjs';

import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import { ownedErrors } from '../../services/http-errors.context';
import type { InspectionsService } from '../../services/inspections.service';
import type { InspectionStatus, InspectionSummary } from '../../types/inspection.types';

export type InspectionTab = InspectionStatus | '';

export const INSPECTION_TABS: readonly { readonly value: InspectionTab; readonly label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'SUBMITTED', label: 'Aprovar' },
  { value: 'PENDING', label: 'Em andamento' },
  { value: 'APPROVED', label: 'Aprovadas' },
  { value: 'REJECTED', label: 'Recusadas' },
];

/** The numbers of the company, or of one car (`vehicleId`): the summary, and the total of the list. */
export function inspectionTotalSources(
  service: Pick<InspectionsService, 'peek' | 'summary'>,
  vehicleId: string,
): Record<InspectionTab, Observable<number | null>> {
  const car = vehicleId ? { vehicleId } : {};
  const summary = service
    .summary(car, ownedErrors())
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  const read = (key: keyof InspectionSummary) => summary.pipe(map((s) => s?.[key] ?? null));
  return {
    '': service.peek({ ...car, page: 0, size: 1 }, ownedErrors()).pipe(map((res) => res.total ?? null)),
    SUBMITTED: read('submitted'),
    PENDING: read('pending'),
    APPROVED: read('approved'),
    REJECTED: read('rejected'),
  };
}

export function inspectionKpis(
  total: (key: InspectionTab) => number | null,
  decides = true,
): ListKpis {
  const all = total('');
  const blocks = (n: number | null) => (all !== null && all <= MAX_BLOCKS ? partsOf(n, all) : null);
  const words = (n: number | null, none: string, one: string, many: string) =>
    n === null ? null : n === 0 ? none : n === 1 ? one : many;
  const waiting = total('SUBMITTED');
  const approved = total('APPROVED');
  const going = total('PENDING');
  const refused = total('REJECTED');
  return [
    {
      key: 'submitted',
      label: 'Para aprovar',
      icon: 'camera',
      value: waiting,
      detail: decides
        ? words(waiting, 'Nada espera você', 'Espera você', 'Esperam você')
        : words(waiting, 'Nenhuma agora', 'Espera a revisão', 'Esperam a revisão'),
      parts: blocks(waiting),
    },
    {
      key: 'approved',
      label: 'Aprovadas',
      icon: 'check',
      value: approved,
      detail: approved === 0 ? 'Nenhuma ainda' : 'Com laudo em PDF',
      parts: blocks(approved),
    },
    {
      key: 'pending',
      label: 'Em andamento',
      icon: 'clock',
      value: going,
      detail: going === 0 ? 'Nenhuma agora' : 'Faltam fotos',
      parts: blocks(going),
    },
    {
      key: 'rejected',
      label: 'Recusadas',
      icon: 'close',
      value: refused,
      detail: words(refused, 'Nenhuma', 'Aguarda nova', 'Aguardam nova'),
      parts: blocks(refused),
      tone: 'danger',
    },
  ];
}
