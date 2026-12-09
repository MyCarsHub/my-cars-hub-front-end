/**
 * Per-tab note of what this tab created and is about to pay for or wait on. Two readers:
 * `/billing/success` ("Agora você está na …", artboard 6b) and the blocking sheet of a company
 * waiting for the owner (the owner's e-mail, until the backend sends it). sessionStorage on
 * purpose: the same-tab Stripe round trip keeps it, and nothing outlives the session.
 *
 * Pure (no DI) so the return page reads it without pulling the HTTP service in.
 */
export const ADD_COMPANY_RETURN_KEY = 'addCompanyReturn';

export interface AddCompanyReturnNote {
  companyId: string;
  companyName: string;
  /** The company the person was in before ("Para voltar à Locadora Exemplo…"). */
  previousCompanyName: string;
  ownerEmail: string | null;
}

export function parseAddCompanyReturnNote(raw: string | null): AddCompanyReturnNote | null {
  if (!raw) return null;
  try {
    const note = JSON.parse(raw) as Partial<AddCompanyReturnNote> | null;
    if (!note || typeof note.companyId !== 'string' || typeof note.companyName !== 'string') {
      return null;
    }
    return {
      companyId: note.companyId,
      companyName: note.companyName,
      previousCompanyName: typeof note.previousCompanyName === 'string' ? note.previousCompanyName : '',
      ownerEmail: typeof note.ownerEmail === 'string' ? note.ownerEmail : null,
    };
  } catch {
    return null;
  }
}
