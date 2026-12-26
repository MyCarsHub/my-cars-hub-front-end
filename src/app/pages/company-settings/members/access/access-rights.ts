/** What the page needs to know of a person to say who may change the access. */
export interface TeamMember {
  readonly role: string;
  readonly isSelf: boolean;
}

export interface AccessRights {
  /** Change the permissions of someone of the team. */
  readonly edit: boolean;
  /** Move someone between Gerenciador and Equipe. */
  readonly swap: boolean;
}

const NONE: AccessRights = { edit: false, swap: false };

/** Runs the company with an access of its own: the manager and the people of the team. */
export const isTeam = (row: { readonly role: string }): boolean =>
  row.role === 'MANAGER' || row.role === 'STAFF';

/**
 * The server's rule, decided before the tap: nobody changes their own access, the owner and the
 * manager change someone of the team, and only the owner moves a person to or from Gerenciador.
 */
export function accessRights(row: TeamMember, callerRole: string | null): AccessRights {
  if (row.isSelf || !isTeam(row)) return NONE;
  const owner = callerRole === 'OWNER';
  return { edit: row.role === 'STAFF' && (owner || callerRole === 'MANAGER'), swap: owner };
}
