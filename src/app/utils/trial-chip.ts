import type { AccessStatus } from '../types/billing-access.types';
import { parseServerTime } from './server-time';

const DAY_MS = 86_400_000;

/**
 * Chip "Teste · N dias" ao lado do papel no bloco da empresa (canvas "Onboarding: fluxo
 * revisado (07/12)", prancha `OnbFxTesteMenuProp`).
 *
 * Só no plano de TESTE em andamento: `TRIAL_ACTIVE` sozinho não basta, porque um plano pago
 * também pode estar em período de teste (o `/billing` faz a mesma distinção). Lê o
 * `access-status` que o shell já carrega, sem chamada nova. Dias contados como no `/billing`
 * (arredondados para cima); zero ou menos = sem chip.
 */
export function trialChipLabel(access: AccessStatus | null, now: number): string | null {
  if (!access || access.status !== 'TRIAL_ACTIVE') return null;
  const plan = (access.plan?.name ?? '').trim().toUpperCase();
  if (plan !== 'TRIAL' && plan !== 'FREE') return null;
  const end = parseServerTime(access.trialEndsAt);
  if (!end) return null;
  const days = Math.ceil((end.getTime() - now) / DAY_MS);
  if (days <= 0) return null;
  return days === 1 ? 'Teste · 1 dia' : `Teste · ${days} dias`;
}
