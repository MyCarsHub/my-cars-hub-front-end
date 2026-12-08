import { HttpClient } from '@angular/common/http';
import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  InviteAdditionalCompany,
  AdditionalCheckoutResponse,
  AdditionalCompanyPricing,
  CreateAdditionalCompanyRequest,
  CreateAdditionalCompanyResponse,
} from '../types/add-company.types';
import { SessionService } from './session.service';
import {
  ADD_COMPANY_RETURN_KEY,
  AddCompanyReturnNote,
  parseAddCompanyReturnNote,
} from './add-company-return-note';

const COMPANIES = `${environment.apiUrl}/companies`;

export { ADD_COMPANY_RETURN_KEY } from './add-company-return-note';
export type { AddCompanyReturnNote } from './add-company-return-note';

/**
 * `additional` of the invite accept, kept from the invite landing to `/convite/cadastro`,
 * whose own `GET /invite-onboarding` does not carry it. Read once when the wizard opens: the
 * sign-in at the end of the wizard clears the session storage.
 */
export const INVITE_ADDITIONAL_KEY = 'inviteAdditional';

/** HTTP side of "Adicionar locadora". No state: the page and the blocking sheet hold their own. */
@Injectable({ providedIn: 'root' })
export class AddCompanyService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly document = inject(DOCUMENT);

  /**
   * Hands THIS tab over to the Stripe checkout (card only). Same tab on purpose: the session,
   * already switched to the new company, is what the return page reads.
   */
  goToCheckout(url: string): void {
    this.document.location.assign(url);
  }

  /** The three plans with the server-side 10% already applied. */
  pricing(): Observable<AdditionalCompanyPricing[]> {
    return this.http
      .get<AdditionalCompanyPricing[]>(`${COMPANIES}/additional/pricing`)
      .pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
  }

  create(request: CreateAdditionalCompanyRequest): Observable<CreateAdditionalCompanyResponse> {
    return this.http.post<CreateAdditionalCompanyResponse>(`${COMPANIES}/additional`, request);
  }

  resendInvite(companyId: string): Observable<void> {
    return this.http.post<void>(`${COMPANIES}/${companyId}/additional/invite/resend`, {});
  }

  updateOwnerEmail(companyId: string, ownerEmail: string): Observable<void> {
    return this.http.patch<void>(`${COMPANIES}/${companyId}/additional/owner-email`, {
      ownerEmail,
    });
  }

  /** Card checkout for a company waiting for its first payment. */
  checkout(companyId: string): Observable<string> {
    return this.http
      .post<AdditionalCheckoutResponse>(`${COMPANIES}/${companyId}/additional/checkout`, {})
      .pipe(map((res) => res?.checkoutUrl?.trim() ?? ''));
  }

  readReturnNote(): AddCompanyReturnNote | null {
    return parseAddCompanyReturnNote(this.session.getItem(ADD_COMPANY_RETURN_KEY));
  }

  writeReturnNote(note: AddCompanyReturnNote): void {
    this.session.setItem(ADD_COMPANY_RETURN_KEY, JSON.stringify(note));
  }

  clearReturnNote(): void {
    this.session.removeItem(ADD_COMPANY_RETURN_KEY);
  }

  writeInviteAdditional(additional: InviteAdditionalCompany | null | undefined): void {
    if (additional) this.session.setItem(INVITE_ADDITIONAL_KEY, JSON.stringify(additional));
    else this.session.removeItem(INVITE_ADDITIONAL_KEY);
  }

  readInviteAdditional(): InviteAdditionalCompany | null {
    const raw = this.session.getItem(INVITE_ADDITIONAL_KEY);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as Partial<InviteAdditionalCompany> | null;
      if (!value || typeof value.companyName !== 'string' || typeof value.planCode !== 'string') {
        return null;
      }
      return {
        companyName: value.companyName,
        planCode: value.planCode,
        discountedPrice: typeof value.discountedPrice === 'number' ? value.discountedPrice : 0,
        payer: value.payer === 'OWNER' ? 'OWNER' : 'ME',
        document: value.document ?? null,
        address: value.address ?? null,
        inviterName: value.inviterName ?? null,
      };
    } catch {
      return null;
    }
  }
}
