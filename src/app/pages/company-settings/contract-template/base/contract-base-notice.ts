import { usesPartyFields } from '../contract-party-fields';
import { ContractBase } from './contract-base.types';

/** O selo da folha quando o texto-base ainda não passou pelo advogado. */
export interface ContractDraftNotice {
  label: string;
  /** Uma frase sobre o que mudou; só a versão de três partes tem. */
  detail: string | null;
}

export const THREE_PARTY_DRAFT_NOTICE: ContractDraftNotice = {
  label: 'Minuta em revisão jurídica',
  detail:
    'Você tem carro de proprietário: nesse aluguel o contrato tem três partes, o proprietário (LOCADOR), ' +
    'a sua locadora (ADMINISTRADORA) e o motorista (LOCATÁRIO). No aluguel de carro seu, o trecho do ' +
    'proprietário sai sozinho. O texto novo ainda está com o advogado.',
};

export const DRAFT_NOTICE: ContractDraftNotice = {
  label: 'Rascunho, aguardando revisão jurídica',
  detail: null,
};

/**
 * Selo do «Montar do zero»: nenhum quando o texto já foi revisado (`draft: false`); a minuta de
 * três partes quando alguma cláusula usa campo de proprietário ou administradora (o backend manda
 * essa versão a quem tem carro de terceiro); senão, o rascunho comum.
 */
export function draftNoticeOf(base: ContractBase | null): ContractDraftNotice | null {
  if (!base?.draft) return null;
  return base.clauses.some((c) => usesPartyFields(c.text)) ? THREE_PARTY_DRAFT_NOTICE : DRAFT_NOTICE;
}
