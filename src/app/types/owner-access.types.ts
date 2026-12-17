/**
 * Acesso do proprietário à área dele (`/v1/owners/{ownerId}/access`), visto pela locadora.
 * NONE: sem acesso nem convite · INVITED: convite pendente · ACTIVE: ele já entra.
 */
export type OwnerAccessState = 'NONE' | 'INVITED' | 'ACTIVE';

export interface OwnerAccessStatus {
  state: OwnerAccessState;
  /** Da conta (ACTIVE) ou do convite (INVITED); ausente em NONE. */
  email?: string | null;
  inviteExpiresAt?: string | null;
  emailDelivery?: string | null;
}

export interface OwnerAccessInviteRequest {
  email: string;
}
