import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { OwnerAccessState } from '../types/owner-access.types';

/**
 * O chip do acesso do proprietário: o mesmo rótulo e a mesma cor no cartão do detalhe
 * (`app-owner-access-card`) e no atalho "Convidar proprietário" de Convites e Membros.
 */
export const OWNER_ACCESS_CHIP: Readonly<
  Record<OwnerAccessState, { tone: StatusChipTone; label: string }>
> = {
  NONE: { tone: 'neutral', label: 'Sem acesso' },
  INVITED: { tone: 'amber', label: 'Convite enviado' },
  ACTIVE: { tone: 'green', label: 'Ativo' },
};

/** Query param que abre o convite no detalhe do proprietário (`/proprietarios/:id?convidar=1`). */
export const OWNER_INVITE_PARAM = 'convidar';
