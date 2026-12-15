import type { FineLookupVehicleStatus } from '../../../types/fine-lookup.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { blockedReason } from '../../../services/fine-lookup-batch.service';

/**
 * `ok`: escolhível. `renavam`: sem RENAVAM. `used`: já usou as buscas do mês. `blocked`: o
 * servidor recusou no último envio. `checking`: o GET do carro ainda não voltou. `failed`: o GET
 * falhou, com "Tentar de novo". Só `ok` marca.
 */
export type CarRowKind = 'ok' | 'renavam' | 'used' | 'blocked' | 'checking' | 'failed';

/** Uma linha da escolha de carros do "Buscar agora". */
export interface CarRow {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly reason: string;
  readonly kind: CarRowKind;
  readonly lastRunDate: string | null;
}

export interface CarRowsInput {
  readonly missingIds: readonly string[] | null;
  readonly statuses: ReadonlyMap<string, FineLookupVehicleStatus>;
  readonly failed: ReadonlySet<string>;
  readonly blocked: ReadonlyMap<string, string>;
  /** "Ver como" do admin: pago pela plataforma, sem o limite de 5 buscas por carro. */
  readonly platformPaid: boolean;
}

/** As linhas da escolha de carros: a frota sem os vendidos, cada carro com o seu estado. */
export function carRows(all: readonly VehicleListItem[], i: CarRowsInput): CarRow[] {
  const missing = new Set(i.missingIds ?? []);
  return all
    .filter((v) => !v.sold)
    .map((v) =>
      row(v, {
        st: i.statuses.get(v.id),
        failed: i.failed.has(v.id),
        missing: missing.has(v.id),
        blockedCode: i.blocked.get(v.id) ?? null,
        platformPaid: i.platformPaid,
      }),
    );
}

function row(
  v: VehicleListItem,
  o: {
    st: FineLookupVehicleStatus | undefined;
    failed: boolean;
    missing: boolean;
    blockedCode: string | null;
    platformPaid: boolean;
  },
): CarRow {
  const { st, failed, missing } = o;
  const base = {
    id: v.id,
    plate: v.plate,
    model: `${v.model} · ${v.yearModel}`,
    lastRunDate: st?.lastRun?.date ?? null,
  };
  if (missing || (st && !st.queryable)) return { ...base, kind: 'renavam', reason: 'Sem RENAVAM' };
  if (o.blockedCode !== null) {
    return { ...base, kind: 'blocked', reason: blockedReason(o.blockedCode) };
  }
  if (!st) {
    return failed
      ? { ...base, kind: 'failed', reason: 'Não foi possível verificar' }
      : { ...base, kind: 'checking', reason: 'Verificando…' };
  }
  if (
    !o.platformPaid &&
    (st.limitReason === 'VEHICLE' || st.manualLookupsThisMonth >= st.manualLimit)
  ) {
    return { ...base, kind: 'used', reason: `Já buscou ${st.manualLimit} vezes este mês` };
  }
  return { ...base, kind: 'ok', reason: '' };
}

export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, ' ')
    .trim()
    .toLowerCase();
}
