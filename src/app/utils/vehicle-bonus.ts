/**
 * Veículos bônus (01/12/2026): o admin dá veículos a mais por cima do teto do plano. Estas funções
 * escrevem o uso do jeito que o admin e o cliente leem — "25 de 25 + 5 bônus" — e dividem a barra
 * em duas partes: o que está em uso e a faixa do bônus ainda livre, sobre o limite total.
 */

/** `yyyy-MM-dd` (ou um instante que começa assim) -> "31/03/2027"; vazio ou fora do formato -> nulo. */
export function bonusDay(raw: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

/** "até 31/03/2027" ou, sem data de fim, "até você tirar" (a voz do admin). */
export function bonusUntilAdmin(endsAt: string | null | undefined): string {
  const day = bonusDay(endsAt);
  return day ? `até ${day}` : 'até você tirar';
}

/** Bônus que vale agora: número inteiro positivo; o resto é "sem bônus". */
export function activeBonus(quantity: number | null | undefined): number {
  return typeof quantity === 'number' && Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 0;
}

/** "25 de 25" ou "25 de 25 + 5 bônus". */
export function vehicleUsageText(vehicles: number, planLimit: number, bonus: number): string {
  const base = `${vehicles} de ${planLimit}`;
  return bonus > 0 ? `${base} + ${bonus} bônus` : base;
}

export interface VehicleUsageBar {
  /** Plano + bônus: a escala da barra. */
  total: number;
  /** Parte em uso, em % do total (0 a 100). */
  usedPct: number;
  /** Faixa do bônus ainda livre, em % do total; zero sem bônus. */
  bonusPct: number;
}

/**
 * A barra sobre plano + bônus. O uso cobre o que está cadastrado; a faixa do bônus é a parte do bônus
 * que ainda não foi usada (com 25 de 25 + 5, 83% em uso e 17% de bônus livre).
 */
export function vehicleUsageBar(vehicles: number, planLimit: number, bonus: number): VehicleUsageBar {
  const total = planLimit + bonus;
  if (total <= 0) return { total, usedPct: 0, bonusPct: 0 };
  const used = clampPct((vehicles / total) * 100);
  const bonusFree = bonus > 0 ? clampPct(((total - Math.max(vehicles, planLimit)) / total) * 100) : 0;
  return { total, usedPct: used, bonusPct: Math.min(bonusFree, 100 - used) };
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}
