import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { AdminVehicleBonus } from '../types/admin-company.types';

export interface VehicleBonusRequest {
  quantity: number;
  /** `yyyy-MM-dd`; nulo = até alguém tirar. */
  endsAt: string | null;
  /** Vai para a auditoria; nulo quando o admin não escreveu nada. */
  reason: string | null;
}

/**
 * Veículos bônus (admin, 01/12/2026). Arquivo próprio, como o "Estender teste", para não crescer
 * `AdminCompaniesService`: PUT cria ou troca o bônus; DELETE tira (204).
 */
@Injectable({ providedIn: 'root' })
export class AdminVehicleBonusService {
  private readonly http = inject(HttpClient);

  save(companyId: string, request: VehicleBonusRequest): Observable<AdminVehicleBonus> {
    return this.http.put<AdminVehicleBonus>(this.url(companyId), request);
  }

  remove(companyId: string): Observable<void> {
    return this.http.delete<void>(this.url(companyId));
  }

  private url(companyId: string): string {
    return `${environment.apiUrl}/admin/companies/${companyId}/vehicle-bonus`;
  }
}
