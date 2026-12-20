import {
  InspectionKind,
  InspectionSort,
  InspectionStatus,
  InspectionSummary,
} from '../../types/inspection.types';

// What the `/vistorias` list offers in its filters and tiles. Split from `inspections-list.ts`
// to keep that component under the size gate.

/** O que cada filtro oferece. `ALL` nao vai para a query. */
export const STATUS_OPTIONS: ReadonlyArray<{ value: InspectionStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Situação: Todas' },
  { value: 'SUBMITTED', label: 'Situação: Aguardando aprovação' },
  { value: 'PENDING', label: 'Situação: Em andamento' },
  { value: 'APPROVED', label: 'Situação: Aprovada' },
  { value: 'REJECTED', label: 'Situação: Recusada' },
];

export const KIND_OPTIONS: ReadonlyArray<{ value: InspectionKind | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tipo: Todos' },
  { value: 'CHECKOUT', label: 'Tipo: Retirada' },
  { value: 'CHECKIN', label: 'Tipo: Devolução' },
  // Vistoria de FROTA (sem aluguel): nasce na porta "Fazer vistoria" do dono e nao tem par
  // em retirada/devolucao. Sem esta opcao ela nao teria como ser filtrada.
  { value: 'FLEET', label: 'Tipo: Frota' },
];

export const SORT_OPTIONS: ReadonlyArray<{ value: InspectionSort; label: string }> = [
  { value: 'date,desc', label: 'Ordenar: Mais recentes' },
  { value: 'date,asc', label: 'Ordenar: Mais antigas' },
];
/** Os quatro tiles, na ordem do desenho. */
export interface KpiTile {
  readonly key: keyof InspectionSummary;
  readonly variant: 'primary' | 'emerald-dark' | 'emerald' | 'white';
  readonly label: string;
  readonly detail: string;
}

export const KPI_TILES: readonly KpiTile[] = [
  {
    key: 'submitted',
    variant: 'primary',
    label: 'Aguardando aprovação',
    detail: 'precisam da sua decisão',
  },
  { key: 'pending', variant: 'emerald-dark', label: 'Em andamento', detail: 'fotos sendo tiradas' },
  { key: 'approved', variant: 'emerald', label: 'Aprovadas', detail: 'laudo em PDF disponível' },
  { key: 'rejected', variant: 'white', label: 'Recusadas', detail: 'aguardam nova vistoria' },
];
