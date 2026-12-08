import { signal } from '@angular/core';

/**
 * FEAT-0573 — avisa que a lista `features` da sessão mudou (login, `/auth/me`, logout).
 *
 * Fica num arquivo sem dependências de propósito: `AuthService` (bundle inicial) só precisa
 * deste sinal, e o `FeatureFlagsService` (código preguiçoso) relê a sessão a cada mudança.
 * Sem isto, um logout seguido de login na mesma aba deixava a chave presa no valor antigo.
 */
export const featuresSessionVersion = signal(0);

export function markFeaturesChanged(): void {
  featuresSessionVersion.update((v) => v + 1);
}

/** Selos, nível e checklist "Comece por aqui" da locadora (canvas de 07/12). */
export const COMPANY_ACHIEVEMENTS_FEATURE = 'COMPANY_ACHIEVEMENTS';

/**
 * Pré-checagem barata, sem injetar nada: a lista crua da sessão (chave `features`) cita o
 * recurso? Quem passa daqui ainda pergunta ao `FeatureFlagsService` (que também desliga na
 * sessão de suporte). Serve para a chave desligada não montar serviço nem chamada nenhuma —
 * a tela fica exatamente como antes. Ilegível = não citado.
 */
export function isFeatureListed(raw: string | null, feature: string): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.includes(feature);
  } catch {
    return false;
  }
}
