/**
 * Central source-of-truth for status labels / chip colors for the three
 * operational status enums exposed by the backend:
 * - Driver  → AVAILABLE | WORKING | SUSPENDED
 * - Rental  → RESERVED  | ACTIVE  | COMPLETED | CANCELED
 * - Vehicle → AVAILABLE | RENTED  | MAINTENANCE | INACTIVE | SINISTRO
 *
 * Every page that renders a status badge / chip / dropdown MUST read from
 * these maps so labels and colors stay consistent across the app.
 *
 * The enum values themselves match the backend (see
 * `br.com.my_cars_hub.my_cars_hub.domain.enumerated.*StatusEnum`) — do NOT
 * translate the raw values, only their `label`.
 */

import { DriverStatus } from '../types/driver.types';
import { RentalStatus } from '../types/rental.types';
import type {
  FineSeverity,
  FineStatus,
} from '../types/fine.types';
import type {
  MaintenanceStatus,
  MaintenanceType,
} from '../types/maintenance.types';
import type { FinancingStatus, IpvaStatus } from '../types/vehicle.types';
import type { InspectionKind, InspectionStatus } from '../types/inspection.types';
import type {
  InsuranceCoverage,
  InsurancePaymentMethod,
  InsuranceStatus,
} from '../types/insurance.types';

export type VehicleStatus = 'AVAILABLE' | 'RENTED' | 'MAINTENANCE' | 'INACTIVE' | 'SINISTRO';

export interface StatusMeta {
  /** Human-friendly PT-BR label rendered inside the badge. */
  label: string;
  /** Tailwind classes (bg + text) — apply via `[class]` binding. */
  chip: string;
  /** Solid hex color for inline SVG charts (dashboard sparklines etc.). */
  color: string;
}

// ---------------------------------------------------------------- driver

export const DRIVER_STATUS_META: Record<DriverStatus, StatusMeta> = {
  AVAILABLE: {
    label: 'Disponível',
    chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
    color: '#10b981',
  },
  WORKING: {
    label: 'Em serviço',
    chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300',
    color: '#3b82f6',
  },
  SUSPENDED: {
    label: 'Suspenso',
    chip: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300',
    color: '#ef4444',
  },
};

export function driverStatusMeta(status: DriverStatus): StatusMeta {
  return DRIVER_STATUS_META[status];
}

// ---------------------------------------------------------------- rental

export const RENTAL_STATUS_META: Record<RentalStatus, StatusMeta> = {
  RESERVED: {
    label: 'Reservado',
    chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200',
    color: '#f59e0b',
  },
  ACTIVE: {
    label: 'Ativo',
    chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200',
    color: '#3b82f6',
  },
  COMPLETED: {
    label: 'Concluído',
    chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
    color: '#10b981',
  },
  CANCELED: {
    label: 'Cancelado',
    chip: 'bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-200',
    color: '#ef4444',
  },
};

export function rentalStatusMeta(status: RentalStatus): StatusMeta {
  return RENTAL_STATUS_META[status];
}

// --------------------------------------------------------------- vehicle

export const VEHICLE_STATUS_META: Record<VehicleStatus, StatusMeta> = {
  AVAILABLE: {
    label: 'Disponível',
    chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
    color: '#10b981',
  },
  RENTED: {
    label: 'Alugado',
    chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300',
    color: '#3b82f6',
  },
  MAINTENANCE: {
    label: 'Manutenção',
    chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200',
    color: '#f59e0b',
  },
  INACTIVE: {
    label: 'Inativo',
    chip: 'bg-surface-strong text-fg-soft',
    color: '#6b7280',
  },
  // O tom `red` do `app-status-chip`: rosa, sem bolinha. Só o chip tem cor.
  SINISTRO: {
    label: 'Sinistro',
    chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200',
    color: '#fb7185',
  },
};

export function vehicleStatusMeta(status: VehicleStatus | string | null | undefined): StatusMeta {
  if (status && status in VEHICLE_STATUS_META) {
    return VEHICLE_STATUS_META[status as VehicleStatus];
  }
  return { label: '—', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft', color: '#6b7280' };
}

// --------------------------------------------------- filter option lists

interface FilterOption<T extends string> {
  value: T | '';
  label: string;
  chip: string;
}

/**
 * O `chip` ja vinha do META; o `label` era REDIGITADO a mao, palavra por
 * palavra. Duas fontes para o mesmo texto: renomear um status no META deixava o
 * filtro exibindo o nome velho, sem nada quebrar. Agora as duas pontas leem do
 * mesmo lugar — e `status-maps.spec.ts` tem o teste de IGUALDADE que impede a
 * proxima copia de nascer (unificar sozinho resolve hoje; o teste e o que
 * resolve amanha).
 */
export const DRIVER_STATUS_FILTER_OPTIONS: FilterOption<DriverStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  {
    value: 'AVAILABLE',
    label: DRIVER_STATUS_META.AVAILABLE.label,
    chip: DRIVER_STATUS_META.AVAILABLE.chip,
  },
  {
    value: 'WORKING',
    label: DRIVER_STATUS_META.WORKING.label,
    chip: DRIVER_STATUS_META.WORKING.chip,
  },
  {
    value: 'SUSPENDED',
    label: DRIVER_STATUS_META.SUSPENDED.label,
    chip: DRIVER_STATUS_META.SUSPENDED.chip,
  },
];

/**
 * EXCECAO DELIBERADA, nao copia esquecida: aqui o rotulo do filtro e PLURAL
 * ("Reservados") e o do META e SINGULAR ("Reservado"), porque o filtro nomeia um
 * CONJUNTO e o selo nomeia UM aluguel. Unificar trocaria a copy de quatro
 * filtros — por isso estes labels ficam escritos, e o `chip` continua vindo do
 * META. O spec afirma essa divergencia de proposito: se alguem "consertar" para
 * o singular, o teste cai e obriga a decisao a ser consciente.
 */
export const RENTAL_STATUS_FILTER_OPTIONS: FilterOption<RentalStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'RESERVED', label: 'Reservados', chip: RENTAL_STATUS_META.RESERVED.chip },
  { value: 'ACTIVE', label: 'Ativos', chip: RENTAL_STATUS_META.ACTIVE.chip },
  { value: 'COMPLETED', label: 'Concluídos', chip: RENTAL_STATUS_META.COMPLETED.chip },
  { value: 'CANCELED', label: 'Cancelados', chip: RENTAL_STATUS_META.CANCELED.chip },
];

/** Mesma unificacao do filtro de motoristas — ver o comentario la em cima. */
export const VEHICLE_STATUS_FILTER_OPTIONS: FilterOption<VehicleStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  {
    value: 'AVAILABLE',
    label: VEHICLE_STATUS_META.AVAILABLE.label,
    chip: VEHICLE_STATUS_META.AVAILABLE.chip,
  },
  { value: 'RENTED', label: VEHICLE_STATUS_META.RENTED.label, chip: VEHICLE_STATUS_META.RENTED.chip },
  {
    value: 'MAINTENANCE',
    label: VEHICLE_STATUS_META.MAINTENANCE.label,
    chip: VEHICLE_STATUS_META.MAINTENANCE.chip,
  },
  {
    value: 'INACTIVE',
    label: VEHICLE_STATUS_META.INACTIVE.label,
    chip: VEHICLE_STATUS_META.INACTIVE.chip,
  },
  {
    value: 'SINISTRO',
    label: VEHICLE_STATUS_META.SINISTRO.label,
    chip: VEHICLE_STATUS_META.SINISTRO.chip,
  },
];

// ------------------------------------------------------------------ fine
// FineStatus and FineSeverity used to live in `types/fine.types.ts`; the
// exports there are now `@deprecated` re-exports of these constants.

// FEAT-0596 — rótulos da prancha aprovada (13/12): "Em aberto" e "Recorrida".
export const FINE_STATUS_META: Record<FineStatus, StatusMeta> = {
  PENDING: { label: 'Em aberto', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
  PAID: { label: 'Paga', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  CONTESTED: { label: 'Recorrida', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300', color: '#3b82f6' },
  CANCELED: { label: 'Cancelada', chip: 'bg-surface-strong text-fg-soft', color: '#6b7280' },
};

export const FINE_STATUS_FILTER_OPTIONS: FilterOption<FineStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'PENDING', label: FINE_STATUS_META.PENDING.label, chip: FINE_STATUS_META.PENDING.chip },
  { value: 'PAID', label: FINE_STATUS_META.PAID.label, chip: FINE_STATUS_META.PAID.chip },
  { value: 'CONTESTED', label: FINE_STATUS_META.CONTESTED.label, chip: FINE_STATUS_META.CONTESTED.chip },
  { value: 'CANCELED', label: FINE_STATUS_META.CANCELED.label, chip: FINE_STATUS_META.CANCELED.chip },
];

export interface FineSeverityMeta extends StatusMeta {
  defaultPoints: number;
}

export const FINE_SEVERITY_META: Record<FineSeverity, FineSeverityMeta> = {
  LEVE: { label: 'Leve', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981', defaultPoints: 3 },
  MEDIA: { label: 'Média', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b', defaultPoints: 4 },
  GRAVE: { label: 'Grave', chip: 'bg-orange-100 dark:bg-orange-500/15 text-orange-800 dark:text-orange-200', color: '#f97316', defaultPoints: 5 },
  GRAVISSIMA: { label: 'Gravíssima', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', color: '#ef4444', defaultPoints: 7 },
};

/**
 * Pontos da CNH que a gravidade implica (CTB: leve 3, média 4, grave 5,
 * gravíssima 7).
 *
 * FIX-0437 — o formulário prometia "preenchido pela gravidade se vazio" e a
 * regra existia, mas só rodava no `(change)` do select. Quem aceitava a
 * gravidade PADRÃO (`MEDIA`) nunca disparava o evento e gravava a multa sem
 * pontos — que é exatamente o caminho mais comum. A função existe para que a
 * mesma regra valha na troca do select E na hora de salvar, sem duas cópias.
 *
 * ATENÇÃO DE CAMADA: isto é a conveniência do FORMULÁRIO, não a regra de
 * domínio. O backend (`FineService`) grava `points` exatamente como recebe e
 * não deriva nada — uma multa criada fora desta tela continua sem pontos. Ver
 * o nó aberto para o backend.
 */
export function defaultPointsForSeverity(severity: FineSeverity): number | null {
  const meta = FINE_SEVERITY_META[severity as keyof typeof FINE_SEVERITY_META];
  return meta && meta.defaultPoints > 0 ? meta.defaultPoints : null;
}

export const FINE_SEVERITY_FILTER_OPTIONS: Array<
  FilterOption<FineSeverity> & { defaultPoints: number }
> = [
  { value: '', label: 'Todas', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft', defaultPoints: 0 },
  // `defaultPoints` vem de `FINE_SEVERITY_META`, como `label` e `chip` — NAO
  // como literal. O rotulo da opcao ("Média (4 pts)") e o numero que o
  // formulario grava saem daqui; enquanto o valor era cravado, a tela podia
  // prometer um numero e salvar outro sem nada quebrar. Foi a divergencia que o
  // FIX-0437 existia para eliminar, reintroduzida um arquivo adiante.
  {
    value: 'LEVE',
    label: FINE_SEVERITY_META.LEVE.label,
    chip: FINE_SEVERITY_META.LEVE.chip,
    defaultPoints: FINE_SEVERITY_META.LEVE.defaultPoints,
  },
  {
    value: 'MEDIA',
    label: FINE_SEVERITY_META.MEDIA.label,
    chip: FINE_SEVERITY_META.MEDIA.chip,
    defaultPoints: FINE_SEVERITY_META.MEDIA.defaultPoints,
  },
  {
    value: 'GRAVE',
    label: FINE_SEVERITY_META.GRAVE.label,
    chip: FINE_SEVERITY_META.GRAVE.chip,
    defaultPoints: FINE_SEVERITY_META.GRAVE.defaultPoints,
  },
  {
    value: 'GRAVISSIMA',
    label: FINE_SEVERITY_META.GRAVISSIMA.label,
    chip: FINE_SEVERITY_META.GRAVISSIMA.chip,
    defaultPoints: FINE_SEVERITY_META.GRAVISSIMA.defaultPoints,
  },
];

// ------------------------------------------------------------ inspection

/**
 * Situacao da vistoria. Rotulos e cores do handoff de vistorias v2: em andamento NEUTRO,
 * aguardando aprovacao AMBAR (e a fila de quem decide), aprovada ESMERALDA, recusada ROSE.
 *
 * `PENDING` e "Em andamento" — o motorista ainda esta tirando as fotos —, nao "Pendente":
 * a palavra "pendente" aqui leria como algo que o DONO deve fazer, e quem deve e o motorista.
 */
export const INSPECTION_STATUS_META: Record<InspectionStatus, StatusMeta> = {
  PENDING: { label: 'Em andamento', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft', color: '#6b7280' },
  SUBMITTED: { label: 'Aguardando aprovação', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
  APPROVED: { label: 'Aprovada', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  REJECTED: { label: 'Recusada', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', color: '#ef4444' },
};

/**
 * Tipo da vistoria. `CHECKOUT` e a RETIRADA do carro e `CHECKIN` a DEVOLUCAO. `FLEET` e a
 * vistoria de frota, sem aluguel — nao tem par no fluxo de retirada/devolucao.
 */
export const INSPECTION_KIND_LABELS: Record<InspectionKind, string> = {
  CHECKOUT: 'Retirada',
  CHECKIN: 'Devolução',
  FLEET: 'Frota',
};

/** O chip de uma vistoria, tolerando um valor que o mapa ainda nao conhece. */
export function inspectionStatusMeta(status: InspectionStatus | string | null | undefined): StatusMeta {
  if (status && status in INSPECTION_STATUS_META) {
    return INSPECTION_STATUS_META[status as InspectionStatus];
  }
  return { label: '—', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft', color: '#6b7280' };
}

// ----------------------------------------------------------- maintenance

export const MAINTENANCE_STATUS_META: Record<MaintenanceStatus, StatusMeta> = {
  SCHEDULED: { label: 'Agendada', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300', color: '#3b82f6' },
  IN_PROGRESS: { label: 'Em andamento', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
  DONE: { label: 'Concluída', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  CANCELED: { label: 'Cancelada', chip: 'bg-surface-strong text-fg-soft', color: '#6b7280' },
};

export const MAINTENANCE_STATUS_FILTER_OPTIONS: FilterOption<MaintenanceStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'SCHEDULED', label: MAINTENANCE_STATUS_META.SCHEDULED.label, chip: MAINTENANCE_STATUS_META.SCHEDULED.chip },
  { value: 'IN_PROGRESS', label: MAINTENANCE_STATUS_META.IN_PROGRESS.label, chip: MAINTENANCE_STATUS_META.IN_PROGRESS.chip },
  { value: 'DONE', label: MAINTENANCE_STATUS_META.DONE.label, chip: MAINTENANCE_STATUS_META.DONE.chip },
  { value: 'CANCELED', label: MAINTENANCE_STATUS_META.CANCELED.label, chip: MAINTENANCE_STATUS_META.CANCELED.chip },
];

export const MAINTENANCE_TYPE_META: Record<MaintenanceType, StatusMeta> = {
  PREVENTIVE: { label: 'Preventiva', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  CORRECTIVE: { label: 'Corretiva', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', color: '#ef4444' },
  INSPECTION: { label: 'Inspeção', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300', color: '#3b82f6' },
  TIRE: { label: 'Pneus', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
  OIL: { label: 'Óleo/filtros', chip: 'bg-orange-100 dark:bg-orange-500/15 text-orange-800 dark:text-orange-200', color: '#f97316' },
  OTHER: { label: 'Outros', chip: 'bg-surface-strong text-fg-soft', color: '#6b7280' },
};

export const MAINTENANCE_TYPE_FILTER_OPTIONS: FilterOption<MaintenanceType>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'PREVENTIVE', label: MAINTENANCE_TYPE_META.PREVENTIVE.label, chip: MAINTENANCE_TYPE_META.PREVENTIVE.chip },
  { value: 'CORRECTIVE', label: MAINTENANCE_TYPE_META.CORRECTIVE.label, chip: MAINTENANCE_TYPE_META.CORRECTIVE.chip },
  { value: 'INSPECTION', label: MAINTENANCE_TYPE_META.INSPECTION.label, chip: MAINTENANCE_TYPE_META.INSPECTION.chip },
  { value: 'TIRE', label: MAINTENANCE_TYPE_META.TIRE.label, chip: MAINTENANCE_TYPE_META.TIRE.chip },
  { value: 'OIL', label: MAINTENANCE_TYPE_META.OIL.label, chip: MAINTENANCE_TYPE_META.OIL.chip },
  { value: 'OTHER', label: MAINTENANCE_TYPE_META.OTHER.label, chip: MAINTENANCE_TYPE_META.OTHER.chip },
];

// ------------------------------------------------------------------ ipva

export const IPVA_STATUS_META: Record<IpvaStatus, StatusMeta> = {
  PAID: { label: 'Pago', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  PENDING: { label: 'Pendente', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
  OVERDUE: { label: 'Vencido', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', color: '#ef4444' },
};

/**
 * IPVA status options exposed as a plain `{value,label}` array — the vehicle
 * form uses this directly as `<select>` options.
 */
export const IPVA_STATUS_OPTIONS: Array<{ value: IpvaStatus; label: string }> = [
  { value: 'PAID', label: IPVA_STATUS_META.PAID.label },
  { value: 'PENDING', label: IPVA_STATUS_META.PENDING.label },
  { value: 'OVERDUE', label: IPVA_STATUS_META.OVERDUE.label },
];

// ------------------------------------------------------------- financing

export const FINANCING_STATUS_META: Record<FinancingStatus, StatusMeta> = {
  ACTIVE: { label: 'Ativo', chip: 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300', color: '#3b82f6' },
  PAID_OFF: { label: 'Quitado', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
};

export const FINANCING_STATUS_FILTER_OPTIONS: FilterOption<FinancingStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'ACTIVE', label: FINANCING_STATUS_META.ACTIVE.label, chip: FINANCING_STATUS_META.ACTIVE.chip },
  { value: 'PAID_OFF', label: FINANCING_STATUS_META.PAID_OFF.label, chip: FINANCING_STATUS_META.PAID_OFF.chip },
];

// ------------------------------------------------------------- insurance

export const INSURANCE_STATUS_META: Record<InsuranceStatus, StatusMeta> = {
  ACTIVE: { label: 'Ativa', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200', color: '#10b981' },
  EXPIRED: { label: 'Expirada', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300', color: '#ef4444' },
  CANCELLED: { label: 'Cancelada', chip: 'bg-surface-strong text-fg-soft', color: '#6b7280' },
  SUSPENDED: { label: 'Suspensa', chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200', color: '#f59e0b' },
};

export const INSURANCE_STATUS_FILTER_OPTIONS: FilterOption<InsuranceStatus>[] = [
  { value: '', label: 'Todos', chip: 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' },
  { value: 'ACTIVE', label: INSURANCE_STATUS_META.ACTIVE.label, chip: INSURANCE_STATUS_META.ACTIVE.chip },
  { value: 'EXPIRED', label: INSURANCE_STATUS_META.EXPIRED.label, chip: INSURANCE_STATUS_META.EXPIRED.chip },
  { value: 'SUSPENDED', label: INSURANCE_STATUS_META.SUSPENDED.label, chip: INSURANCE_STATUS_META.SUSPENDED.chip },
  { value: 'CANCELLED', label: INSURANCE_STATUS_META.CANCELLED.label, chip: INSURANCE_STATUS_META.CANCELLED.chip },
];

export const INSURANCE_COVERAGE_LABELS: Record<InsuranceCoverage, string> = {
  COMPREHENSIVE: 'Compreensiva',
  THEFT: 'Roubo e furto',
  THIRD_PARTY: 'Terceiros',
};

/** Opções `{value,label}` para o `<select>` de cobertura no formulário. */
export const INSURANCE_COVERAGE_OPTIONS: ReadonlyArray<{
  value: InsuranceCoverage;
  label: string;
}> = [
  { value: 'COMPREHENSIVE', label: INSURANCE_COVERAGE_LABELS.COMPREHENSIVE },
  { value: 'THEFT', label: INSURANCE_COVERAGE_LABELS.THEFT },
  { value: 'THIRD_PARTY', label: INSURANCE_COVERAGE_LABELS.THIRD_PARTY },
];

/**
 * Forma de pagamento do prêmio. O backend valida o enum e devolve 400 com
 * `fieldErrors` para qualquer outro valor — por isso o formulário usa `<select>`
 * e não texto livre.
 */
export const INSURANCE_PAYMENT_METHOD_LABELS: Record<InsurancePaymentMethod, string> = {
  PIX: 'Pix',
  BOLETO: 'Boleto',
  CREDIT_CARD: 'Cartão de crédito',
  DEBIT_CARD: 'Cartão de débito',
  BANK_TRANSFER: 'Transferência bancária',
  CASH: 'Dinheiro',
  DIRECT_DEBIT: 'Débito automático',
  OTHER: 'Outro',
};

/** Opções `{value,label}` para o `<select>` de forma de pagamento. */
export const INSURANCE_PAYMENT_METHOD_OPTIONS: ReadonlyArray<{
  value: InsurancePaymentMethod;
  label: string;
}> = [
  { value: 'PIX', label: INSURANCE_PAYMENT_METHOD_LABELS.PIX },
  { value: 'BOLETO', label: INSURANCE_PAYMENT_METHOD_LABELS.BOLETO },
  { value: 'CREDIT_CARD', label: INSURANCE_PAYMENT_METHOD_LABELS.CREDIT_CARD },
  { value: 'DEBIT_CARD', label: INSURANCE_PAYMENT_METHOD_LABELS.DEBIT_CARD },
  { value: 'BANK_TRANSFER', label: INSURANCE_PAYMENT_METHOD_LABELS.BANK_TRANSFER },
  { value: 'CASH', label: INSURANCE_PAYMENT_METHOD_LABELS.CASH },
  { value: 'DIRECT_DEBIT', label: INSURANCE_PAYMENT_METHOD_LABELS.DIRECT_DEBIT },
  { value: 'OTHER', label: INSURANCE_PAYMENT_METHOD_LABELS.OTHER },
];

// ------------------------------------------- licensing expiration badge

export interface LicensingBadge {
  label: string;
  chip: string;
}

/**
 * Consolidated licensing / due-date badge. Given an ISO date (`yyyy-MM-dd` or
 * full ISO), returns a consistent label + Tailwind chip class:
 *   - null/empty → neutral "Sem data"
 *   - past date  → rose "Vencido"
 *   - ≤ 30 days  → amber "Vence em Nd"
 *   - otherwise  → emerald "Em dia até dd/MM/yyyy"
 *
 * Rule extracted from the inline implementations that existed in
 * `vehicles-list` and `maintenance-detail`.
 */
export function licensingBadge(iso: string | null | undefined): LicensingBadge {
  if (!iso) {
    return { label: 'Sem data', chip: 'bg-surface-strong text-fg-soft' };
  }
  const raw = iso.length === 10 ? iso + 'T00:00:00' : iso;
  const expiry = new Date(raw).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((expiry - today) / 86400000);
  if (days < 0) {
    return { label: 'Vencido', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300' };
  }
  if (days <= 30) {
    return { label: `Vence em ${days} dias`, chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200' };
  }
  const formatted = new Date(raw).toLocaleDateString('pt-BR');
  return { label: `Em dia até ${formatted}`, chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
}
