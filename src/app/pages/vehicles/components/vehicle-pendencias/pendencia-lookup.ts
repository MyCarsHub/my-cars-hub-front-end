import { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import { shortDate } from '../../../../utils/fine-display';
import { PENDENCIA_RENAVAM_MISSING } from '../../../../types/fine-lookup-pending-fields';

/**
 * FEAT-0617 — a multa achada pela busca diz isso nas pendências do carro, com o dia em que
 * entrou (canvas Fase 2: "Achada na busca de multas"). Multa lançada à mão não ganha nota.
 */
export function fineFoundNote(p: VehiclePendencia): string | null {
  if (p.type !== 'FINE' || !p.source || p.source === 'MANUAL') return null;
  return p.foundAt ? `Achada na busca de multas em ${shortDate(p.foundAt)}` : 'Achada na busca de multas';
}

/** O detalhe da linha com a nota da busca, quando houver. */
export function withFoundNote(p: VehiclePendencia, detail: string): string {
  const note = fineFoundNote(p);
  return note ? `${detail} · ${note}` : detail;
}

/** FEAT-0625 — a pendência nova do FEAT-0624: o carro está sem RENAVAM e a busca o pula. */
export function isRenavamMissing(p: VehiclePendencia): boolean {
  return (p.type as string) === PENDENCIA_RENAVAM_MISSING;
}

export const RENAVAM_PENDENCIA_TITLE = 'Falta o RENAVAM';
export const RENAVAM_PENDENCIA_DETAIL = 'Sem ele, a busca de multas não confere este carro';

/**
 * Leva à edição do cadastro do carro (o alvo da linha é o próprio veículo). Sem id, nunca
 * monta `/veiculos//editar`: cai na lista de veículos.
 */
export function renavamRoute(p: VehiclePendencia, vehicleId: string | null): string[] {
  const id = p.targetId || vehicleId;
  return id ? ['/veiculos', id, 'editar'] : ['/veiculos'];
}
