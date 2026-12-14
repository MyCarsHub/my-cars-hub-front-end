import type { FineLookupLimitReason } from './fine-lookup.types';

/**
 * Campos novos do backend da busca de multas (branch `feat/fines-phase2-backend`, ainda fora do
 * develop). Nomes finais repassados em 14/12; se algum mudar, troca-se a linha da chave e nada
 * mais.
 *
 * Todo campo é opcional: sem ele, a tela não mostra a linha que dele depende (não inventa
 * número). A leitura passa por `Record<string, unknown>` para que o nome viva num só lugar.
 */
export const PENDING_FIELD = {
  /** FEAT-0616, em `GET fine-lookup-settings`: carros que rodaram (alugados) no mês passado. */
  rentedLastMonth: 'vehiclesRanLastMonth',
  /** FEAT-0624, em `GET fine-lookup-settings`: quantos carros ativos estão sem RENAVAM. */
  missingRenavamCount: 'vehiclesWithoutRenavam',
  /** FEAT-0624, em `GET fine-lookup-settings`: os ids desses carros, na ordem da placa. */
  missingRenavamIds: 'vehicleIdsWithoutRenavam',
  /** FEAT-0641, no corpo do 400 do `lookup-now`: VEHICLE ou SPEND (omitido quando nulo). */
  limitReason: 'limitReason',
  /** FEAT-0641, no corpo do 400 do `lookup-now`: `yyyy-MM-dd` em que o limite libera. */
  limitAvailableOn: 'limitAvailableOn',
} as const;

/**
 * FEAT-0624: o tipo novo de pendência do carro sem RENAVAM. `targetId` é o veículo, urgência
 * `NO_DATE`; só sai com a busca ligada e o carro ativo.
 */
export const PENDENCIA_RENAVAM_MISSING = 'MISSING_RENAVAM';

function field(source: unknown, key: string): unknown {
  return source !== null && typeof source === 'object' ? (source as Record<string, unknown>)[key] : undefined;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** FEAT-0616 — `null` enquanto o backend não manda. */
export function rentedLastMonth(settings: unknown): number | null {
  return count(field(settings, PENDING_FIELD.rentedLastMonth));
}

/** FEAT-0624 — carros sem RENAVAM: contagem e ids. `null` enquanto o backend não manda. */
export function missingRenavam(settings: unknown): { count: number; ids: readonly string[] } | null {
  const n = count(field(settings, PENDING_FIELD.missingRenavamCount));
  if (n === null) return null;
  const raw = field(settings, PENDING_FIELD.missingRenavamIds);
  const ids = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  return { count: n, ids };
}

/** FEAT-0641 — motivo e data do limite no corpo de um 400. */
export function limitFromErrorBody(body: unknown): { reason: FineLookupLimitReason; availableOn: string | null } | null {
  const reason = field(body, PENDING_FIELD.limitReason);
  if (reason !== 'VEHICLE' && reason !== 'SPEND') return null;
  const on = field(body, PENDING_FIELD.limitAvailableOn);
  return { reason, availableOn: typeof on === 'string' ? on : null };
}
