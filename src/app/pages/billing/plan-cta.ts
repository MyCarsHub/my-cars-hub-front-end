/**
 * What the CTA of a given plan card means for THIS customer. Derived from
 * (subscription status × current plan × target plan) — never from the plan
 * code alone, which is what let an unpaid checkout render as "Plano atual".
 */
export type PlanIntent =
  | 'CURRENT'
  | 'PENDING_PAYMENT'
  | 'SUBSCRIBE'
  | 'UPGRADE'
  /** Target is the FREE plan — the only thing `/downgrade` accepts. */
  | 'DOWNGRADE'
  /** Plano pago menor, mesmo ciclo: agendado para a renovação, sem cobrança hoje. */
  | 'PLAN_SWITCH'
  | 'SCHEDULED'
  /** Mensal → Anual: agendado para a renovação, sem cobrança hoje. */
  | 'PERIOD_UPGRADE'
  /** Anual → Mensal: agendado para a renovação, sem cobrança hoje. */
  | 'PERIOD_DOWNGRADE';

export interface PlanCta {
  label: string;
  /** O mesmo botão num cartão que já diz o nome do plano. */
  short?: string;
  disabled: boolean;
  aria?: string;
}

/** O botão de um plano que dá para comprar ou trocar. `first`: ainda não há plano pago. */
export function changeCta(
  intent: PlanIntent,
  name: string,
  first: boolean,
  disabled: boolean,
): PlanCta {
  switch (intent) {
    case 'UPGRADE':
      return first
        ? { label: `Assinar ${name}`, short: 'Assinar', disabled }
        : { label: `Subir para ${name}`, short: 'Mudar', disabled };
    case 'PLAN_SWITCH':
      return { label: `Mudar para ${name}`, short: 'Mudar', disabled };
    case 'PERIOD_UPGRADE':
      return { label: `${name} anual`, disabled };
    case 'PERIOD_DOWNGRADE':
      return { label: `${name} mensal`, disabled };
    default:
      return { label: `Assinar ${name}`, short: 'Assinar', disabled };
  }
}
