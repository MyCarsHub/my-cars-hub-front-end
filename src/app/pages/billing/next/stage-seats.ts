import { showsAsUnlimited } from '../../../utils/plan-limits';
import { seatDots } from '../seat-dots';

/** As vagas do topo da Assinatura: a frase e uma bolinha por vaga. */

export type SeatDot = 'on' | 'off' | 'bonus';

export interface StageSeats {
  /** "12 de 25 carros + 5 bônus". */
  readonly used: string;
  /** "13 vagas livres"; vazio no plano sem limite à vista. */
  readonly free: string;
  /** "Bônus até 31/03/2027". */
  readonly until: string | null;
  readonly dots: readonly SeatDot[];
  /** Frota grande: bolinhas menores, na mesma largura. */
  readonly dense: boolean;
}

export interface StageUsage {
  readonly vehicles: number;
  readonly limit: number;
  readonly bonus?: number;
  readonly bonusUntil?: string | null;
}

/** A partir daqui cabe o dobro por linha. */
const DENSE_DOTS = 39;

/** O teto interno do Enterprise nunca aparece: ali só o que está em uso. */
export function seatsOf(usage: StageUsage | null, plan: string): StageSeats | null {
  if (!usage) return null;
  const { vehicles, limit } = usage;
  if (showsAsUnlimited(plan, limit)) {
    const used = `${vehicles} ${vehicles === 1 ? 'carro' : 'carros'}`;
    return { used, free: '', until: null, dots: [], dense: false };
  }
  const bonus = usage.bonus ?? 0;
  const total = limit + bonus;
  const free = Math.max(0, total - vehicles);
  return {
    used: `${vehicles} de ${limit} carros${bonus ? ` + ${bonus} bônus` : ''}`,
    free: free === 0 ? 'nenhuma vaga livre' : free === 1 ? '1 vaga livre' : `${free} vagas livres`,
    until: bonus && usage.bonusUntil ? `Bônus até ${usage.bonusUntil}` : null,
    dots: seatDots(total, (i) => (i < vehicles ? 'on' : i < limit ? 'off' : 'bonus')),
    dense: total > DENSE_DOTS,
  };
}
