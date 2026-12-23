import { formatBrl } from '../pipes/brl.pipe';

/** Endereço do Emissor Nacional de NFS-e (abre em nova aba). */
export const EMISSOR_NACIONAL_URL = 'https://www.nfse.gov.br/EmissorNacional';

/** Valor como o Emissor pede no campo: "149,90", sem "R$". */
export function emissorAmount(cents: number): string {
  return formatBrl(cents)
    .replace(/^-?R\$\s?/u, '')
    .replace(/\s/gu, '')
    .trim();
}
