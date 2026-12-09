import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type {
  AdminPartner,
  AdminPartnerDetail,
  CreatePartnerRequest,
} from '../../../types/admin-partner.types';
import type { AdminCompanyListItem } from '../../../types/admin-company.types';
import type { PlanResponse } from '../../../types/billing.types';
import type { PagedResponse } from '../../../types/paged.types';

const BASE = `${environment.apiUrl}/admin/partners`;
const COMPANIES = `${environment.apiUrl}/admin/companies`;

/** Basta para achar uma empresa pelo nome; a folha não é uma listagem (o mesmo da folha de cupom). */
const SEARCH_SIZE = 6;

/** Empresa achada na busca de "Tornar parceiro". */
export interface PartnerCandidate {
  id: string;
  name: string;
  documentMasked: string | null;
  planName: string | null;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
}

/**
 * Parceiros (admin, 08/12/2026). Sem estado: cada tela guarda o que leu, como a folha de cupom faz,
 * para uma busca aqui não trocar o que a página Empresas mostra (`AdminCompaniesService` guarda a
 * lista em sinais).
 */
@Injectable({ providedIn: 'root' })
export class AdminPartnersService {
  private readonly http = inject(HttpClient);

  list(): Observable<AdminPartner[]> {
    return this.http.get<AdminPartner[]>(BASE).pipe(map((list) => list ?? []));
  }

  detail(companyId: string): Observable<AdminPartnerDetail> {
    return this.http.get<AdminPartnerDetail>(`${BASE}/${encodeURIComponent(companyId)}`);
  }

  create(request: CreatePartnerRequest): Observable<AdminPartner> {
    return this.http.post<AdminPartner>(BASE, request);
  }

  changePlan(companyId: string, planCode: string): Observable<AdminPartner> {
    return this.http.put<AdminPartner>(`${BASE}/${encodeURIComponent(companyId)}/plan`, { planCode });
  }

  remove(companyId: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/${encodeURIComponent(companyId)}`);
  }

  /** A mesma busca de empresas do admin (`GET /admin/companies?search=`), sem gravar em sinal nenhum. */
  searchCompanies(term: string): Observable<PartnerCandidate[]> {
    const params = new HttpParams().set('search', term.trim()).set('size', String(SEARCH_SIZE));
    return this.http.get<PagedResponse<AdminCompanyListItem>>(COMPANIES, { params }).pipe(
      map((page) =>
        (page.content ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          documentMasked: item.documentMasked,
          planName: item.planName,
          subscriptionStatus: item.subscriptionStatus,
          trialEndsAt: item.trialEndsAt ?? null,
        })),
      ),
    );
  }

  /** Catálogo de planos (o mesmo `/billing/plans` que a folha de cupom lê). */
  plans(): Observable<PlanResponse[]> {
    return this.http
      .get<PlanResponse[]>(`${environment.apiUrl}/billing/plans`)
      .pipe(map((list) => list ?? []));
  }
}
