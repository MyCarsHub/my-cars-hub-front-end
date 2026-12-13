/**
 * O caminho de 4 passos do onboarding v2 (canvas "Onboarding: passos unificados (07/12)"): os
 * mesmos nomes e a mesma contagem ("Passo X de 4") em todo lugar. Fonte única: a tela de
 * onboarding, a barra do caminho, o cartão de próximo passo e o checklist "Comece por aqui" do
 * Dashboard leem daqui.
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
 * O caminho do motorista independente (fase 1, canvas "Motorista independente" v2 de 11/12):
 * "Seus dados" e a conta pronta. Carro, multas e plano entram nas fases 2 e 3 e alongam esta
 * lista, sem mexer no caminho da locadora acima.
 */
export const DRIVER_ONBOARDING_STEPS = ['Seus dados', 'Conta pronta'] as const;

export const DRIVER_ONBOARDING_TOTAL = DRIVER_ONBOARDING_STEPS.length;

/** "Passo 1 de 2". `step` começa em 1. */
export function driverOnboardingStepLabel(step: number): string {
  return `Passo ${step} de ${DRIVER_ONBOARDING_TOTAL}`;
}

/** "Passo 1 de 2: Seus dados" (o texto acessível da barra). */
export function driverOnboardingStepText(step: number): string {
  return `${driverOnboardingStepLabel(step)}: ${DRIVER_ONBOARDING_STEPS[step - 1]}`;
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
