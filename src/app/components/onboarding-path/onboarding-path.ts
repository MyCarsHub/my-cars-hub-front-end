/**
 * O caminho de 4 passos do onboarding v2 (canvas "Onboarding: passos unificados (07/12)"): os
 * mesmos nomes e a mesma contagem ("Passo X de 4") em todo lugar.
 */
export const ONBOARDING_STEPS = [
  'Criar sua conta',
  'Cadastrar o 1º carro',
  'Cadastrar o 1º motorista',
  'Criar o 1º aluguel',
] as const;

export const ONBOARDING_TOTAL = ONBOARDING_STEPS.length;

/** "Passo 3 de 4". `step` começa em 1. */
export function onboardingStepLabel(step: number): string {
  return `Passo ${step} de ${ONBOARDING_TOTAL}`;
}

/** "Passo 3 de 4: Cadastrar o 1º motorista" (o texto acessível da barra). */
export function onboardingStepText(step: number): string {
  return `${onboardingStepLabel(step)}: ${ONBOARDING_STEPS[step - 1]}`;
}

/**
 * Chave do `history.state` que a tela de cadastro manda junto ao navegar para o detalhe depois
 * de salvar. Só com ela o detalhe pergunta pelo caminho e mostra o cartão de próximo passo: quem
 * abre o detalhe pela lista não vê cartão nem dispara requisição.
 */
export const ONBOARDING_NEXT_STATE_KEY = 'onboardingNextStep';

/** O `state` da navegação de depois de salvar: `router.navigate([...], { state: … })`. */
export function onboardingNextState(): Record<string, true> {
  return { [ONBOARDING_NEXT_STATE_KEY]: true };
}

/**
 * A chave `COMPANY_ACHIEVEMENTS` (selos, nível e o checklist "Comece por aqui" do Dashboard)
 * está na lista da sessão? Lida aqui, crua, porque o `FeatureFlagsService` ainda não a conhece
 * nesta base (ela entra com o ramo `feat/company-achievements`). Os links "Ver os 4 passos" e
 * "Ver os selos" e o selo do cartão final só aparecem com ela: sem o checklist e os selos, eles
 * apontariam para nada.
 */
export const COMPANY_ACHIEVEMENTS_KEY = 'COMPANY_ACHIEVEMENTS';

export function isFeatureInSession(raw: string | null, feature: string): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.includes(feature);
  } catch {
    return false;
  }
}
