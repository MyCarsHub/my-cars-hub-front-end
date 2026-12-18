import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { OwnerAccessState } from '../types/owner-access.types';

/**
 * O chip do acesso do proprietário: o mesmo rótulo e a mesma cor no cartão do detalhe
 * (`app-owner-access-card`) e no seletor de proprietário do convite em Membros.
 */
export const OWNER_ACCESS_CHIP: Readonly<
  Record<OwnerAccessState, { tone: StatusChipTone; label: string }>
> = {
  NONE: { tone: 'neutral', label: 'Sem acesso' },
  INVITED: { tone: 'amber', label: 'Convite enviado' },
  ACTIVE: { tone: 'green', label: 'Ativo' },
};

/** O que o proprietário vê quando entra: a frase curta do cartão e do convite em Membros. */
export const OWNER_ACCESS_SCOPE =
  'Ele entra com Google ou com CPF e um código no e-mail, e só consulta: os carros dele, as ' +
  'multas desses carros, os repasses e o nome do motorista. Não altera nada.';

/**
 * Query param que veio do antigo atalho "Convidar proprietário" (`/proprietarios/:id?convidar=1`).
 * Hoje o detalhe só rola até o cartão de acesso e foca o link para Membros.
 */
export const OWNER_INVITE_PARAM = 'convidar';

/** Onde TODO convite mora: a lista de Membros, com o envio e o acompanhamento. */
export const MEMBERS_ROUTE = '/configuracoes/membros';

/** `?convidar=` em Membros abre o diálogo "Convidar pessoa" já no passo certo. */
export const MEMBERS_INVITE_PARAM = 'convidar';
/** `?proprietario=<id>` junto de `convidar=proprietario`: o proprietário já escolhido. */
export const MEMBERS_OWNER_PARAM = 'proprietario';

export type MembersInviteIntent = 'pessoa' | 'proprietario';

/** Query params que abrem Membros no convite deste proprietário (e-mail e envio ali). */
export function ownerInviteQuery(ownerId: string): Record<string, string> {
  return { [MEMBERS_INVITE_PARAM]: 'proprietario', [MEMBERS_OWNER_PARAM]: ownerId };
}
