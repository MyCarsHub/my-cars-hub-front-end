/**
 * O que ainda pode ser cobrado de quem cancela: a busca de multas já feita sai numa fatura à parte,
 * mesmo sem renovação (backend `ExtraChargeEligibility#billableAfterUse`). Por isso a tela diz que o
 * plano não renova, e nunca que não haverá cobrança.
 */
export const LOOKUPS_STILL_BILLED = 'Buscas de multas já feitas ainda podem ser cobradas.';
export const NOT_RENEWING = `O plano não renova. ${LOOKUPS_STILL_BILLED}`;
