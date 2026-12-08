/**
 * Contract of "Adicionar locadora" (canvas "Adicionar locadora (08/12)", v2):
 * `GET /v1/companies/additional/pricing`, `POST /v1/companies/additional` and the actions on a
 * company that waits for its first payment (resend the invite, fix the owner's e-mail, open
 * the card checkout).
 *
 * The 10% discount is computed by the server and only displayed here: `discountedPrice` is
 * never derived from `fullPrice` on the screen.
 */

/** "É minha" or "É de outra pessoa". */
export type AddCompanyOwnership = 'SELF' | 'THIRD_PARTY';

/** "Eu pago" or "O dono paga". SELF is always `ME`. */
export type AddCompanyPayer = 'ME' | 'OWNER';

/** One row of `GET /v1/companies/additional/pricing`. */
export interface AdditionalCompanyPricing {
  planCode: string;
  name: string;
  fullPrice: number;
  discountedPrice: number;
  discountPercent: number;
}

export interface AdditionalCompanyAddress {
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  uf: string;
}

/** `POST /v1/companies/additional` body. */
export interface CreateAdditionalCompanyRequest {
  ownership: AddCompanyOwnership;
  company: {
    name: string;
    hasCnpj: boolean;
    cnpj?: string;
    ownerCpf?: string;
    address: AdditionalCompanyAddress;
  };
  ownerEmail?: string;
  planCode: string;
  payer: AddCompanyPayer;
}

export type AdditionalCompanyStatus = 'AWAITING_PAYMENT' | 'AWAITING_OWNER';

/** `POST /v1/companies/additional` 201. */
export interface CreateAdditionalCompanyResponse {
  companyId: string;
  companyName: string;
  status: AdditionalCompanyStatus;
  checkoutUrl: string | null;
  inviteSent: boolean;
}

/** `POST /v1/companies/{id}/additional/checkout`. */
export interface AdditionalCheckoutResponse {
  checkoutUrl: string;
}

/**
 * `additional` of the invite validate/accept responses: the invite makes the person the OWNER
 * of a company somebody else registered.
 *
 * `document`, `address` and `inviterName` are NOT in the agreed contract yet; the "Confira a
 * locadora" card shows each row only when the backend sends it (same rule as `inviterName` of
 * `InviteValidateResponse`).
 */
export interface InviteAdditionalCompany {
  companyName: string;
  planCode: string;
  discountedPrice: number;
  payer: AddCompanyPayer;
  document?: string | null;
  address?: string | null;
  inviterName?: string | null;
}
