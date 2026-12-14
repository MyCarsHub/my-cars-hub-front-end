import { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import { shortDate } from '../../../../utils/fine-display';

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
