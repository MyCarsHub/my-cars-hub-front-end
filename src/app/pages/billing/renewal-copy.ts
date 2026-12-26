/**
 * O que ainda pode ser cobrado de quem cancela: a busca de multas já feita sai numa fatura à parte,
 * mesmo sem renovação (backend `ExtraChargeEligibility#billableAfterUse`). Por isso a tela diz que o
 * plano não renova, e nunca que não haverá cobrança.
 */
const LOOKUPS_STILL_BILLED = 'Buscas de multas já feitas ainda podem ser cobradas.';
export const NOT_RENEWING = `O plano não renova. ${LOOKUPS_STILL_BILLED}`;

/** Cancelar ou voltar ao gratuito não desfaz a fatura que já está em aberto. */
export const OPEN_INVOICE_STILL_BILLED = 'A fatura em aberto ainda pode ser cobrada.';

/** O que continua podendo ser cobrado de quem sai do plano, com ou sem fatura em aberto. */
export function stillBilled(owes: boolean): string {
  return owes
    ? 'A fatura em aberto e as buscas de multas já feitas ainda podem ser cobradas.'
    : LOOKUPS_STILL_BILLED;
}
