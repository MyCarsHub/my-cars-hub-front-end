/**
 * Busca de multas da empresa corrente (FEAT-0595), ao lado de `fine-lookup-settings`:
 * `GET /v1/companies/current/fine-lookup/usage`, `GET .../vehicles/{id}` e
 * `POST .../vehicles/{id}/lookup-now`. Leitura e "Buscar agora": OWNER e MANAGER.
 *
 * Os campos que o backend ainda está construindo NÃO moram aqui: ficam em
 * `fine-lookup-pending-fields.ts`, onde um nome trocado é uma linha só.
 */

/** Como a consulta terminou, como o backend grava. */
export type FineLookupOutcome =
  | 'COMPLETED'
  | 'NOT_FOUND'
  | 'PENDING'
  | 'FAILED'
  | 'INVALID'
  | 'OUT_OF_BALANCE'
  | 'MISCONFIGURED'
  | 'CLAIMED';

export type FineLookupTrigger = 'SCHEDULED' | 'RENTAL_RETURN' | 'MANUAL';

/** Uma consulta de um carro (`FineLookupRunDto`). */
export interface FineLookupRun {
  runId: string;
  vehicleId: string;
  /** `yyyy-MM-dd`, Brasília. */
  date: string;
  checkedAt: string | null;
  trigger: FineLookupTrigger;
  outcome: FineLookupOutcome;
  finesFound: number;
  finesCreated: number;
  /** Centavos cobrados; `null` = não cobrada. */
  billedCents: number | null;
  /** Fontes que não responderam nesta busca; a próxima tenta de novo. Vazio = todas responderam. */
  failedSources?: string[];
  /** Total por órgão que a base estadual declara e que a lista de multas ainda não traz. */
  unlistedFines?: FineLookupUnlisted[];
}

/** Multa "não listada": só o valor por órgão, sem auto. */
export interface FineLookupUnlisted {
  agency: string;
  amountCents: number;
}

/** Uso do mês da empresa (`FineLookupUsageDto`). */
export interface FineLookupUsage {
  /** `yyyy-MM`, Brasília. */
  month: string;
  lookupEnabled: boolean;
  /** "Buscar agora" disponível no billing. */
  manualAvailable: boolean;
  unavailableReason: string | null;
  manualUnitPriceCents: number;
  /** Limite de gasto do mês, em centavos. */
  manualCapCents: number;
  /** O que já conta no limite de gasto: buscas cobradas e em andamento. Falha não conta. */
  manualSpentCents: number;
  /** O que vai para a fatura: só buscas que responderam. */
  manualBilledCents: number;
  /** Buscas avulsas do mês, todas (inclusive as que não responderam). */
  manualLookups: number;
  /** 80% do limite: daqui em diante, "Perto do limite". */
  capWarningThresholdCents: number;
  capWarningSent: boolean;
  vehicleManualLimit: number;
  vehiclesChecked: number;
  /** Multas novas trazidas pelas buscas do mês. */
  newFines: number;
  lookups: number;
  lastRun: FineLookupRun | null;
  /** Próxima passada do job; `null` com a busca desligada. */
  nextPassAt: string | null;
}

/** Limite mensal que segurou o "Buscar agora" (FEAT-0629). */
export type FineLookupLimitReason = 'VEHICLE' | 'SPEND';

/** Busca de um carro (`FineLookupVehicleStatusDto`). */
export interface FineLookupVehicleStatus {
  vehicleId: string;
  /** Placa e RENAVAM preenchidos e carro não vendido. */
  queryable: boolean;
  lastRun: FineLookupRun | null;
  manualLookupsThisMonth: number;
  manualLimit: number;
  priceCents: number;
  canLookupNow: boolean;
  /** Código de `FineManualLookupBlock`; `null` quando pode. */
  blockedReason: string | null;
  limitReason: FineLookupLimitReason | null;
  /** `yyyy-MM-dd`: o dia em que o limite libera. */
  limitAvailableOn: string | null;
}

/** Resposta do `POST lookup-now` (`FineManualLookupResultDto`). */
export interface FineManualLookupResult {
  run: FineLookupRun;
  billed: boolean;
  priceCents: number;
  replayed: boolean;
  vehicleManualLookups: number;
  vehicleManualLimit: number;
  manualSpentCents: number;
  manualCapCents: number;
}

/** Códigos de `FineManualLookupBlock` (400 do POST e `blockedReason` do GET do carro). */
export const FINES_VEHICLE_NOT_QUERYABLE = 'FINES_VEHICLE_NOT_QUERYABLE';
export const FINES_MANUAL_VEHICLE_LIMIT = 'FINES_MANUAL_VEHICLE_LIMIT';
export const FINES_MANUAL_CAP_REACHED = 'FINES_MANUAL_CAP_REACHED';
export const FINES_MANUAL_UNAVAILABLE = 'FINES_MANUAL_UNAVAILABLE';
export const FINES_LOOKUP_PENDING = 'FINES_LOOKUP_PENDING';
export const FINES_LOOKUP_IN_PROGRESS = 'FINES_LOOKUP_IN_PROGRESS';
export const FINES_LOOKUP_PROVIDER_UNAVAILABLE = 'FINES_LOOKUP_PROVIDER_UNAVAILABLE';
export const FINES_LOOKUP_BUSY = 'FINES_LOOKUP_BUSY';
