import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  OwnerAreaFineDto,
  OwnerAreaPayoutMonthDto,
  OwnerAreaProfileDto,
  OwnerAreaVehicleDto,
  OwnerCar,
  OwnerFine,
  OwnerPayoutMonth,
  OwnerProfile,
} from '../types/owner-area.types';
import {
  toOwnerCar,
  toOwnerFine,
  toOwnerPayoutMonth,
  toOwnerProfile,
} from '../utils/owner-area-mapping';

const API = `${environment.apiUrl}/owner-area`;

/**
 * Leituras da área do proprietário. Nenhuma rota recebe id de empresa ou de proprietário: quem é o
 * dono vem do token (`OwnerAreaAccess` no backend). Não há escrita: o papel é só leitura.
 */
@Injectable({ providedIn: 'root' })
export class OwnerAreaService {
  private readonly http = inject(HttpClient);

  profile(): Observable<OwnerProfile> {
    return this.http.get<OwnerAreaProfileDto>(`${API}/me`).pipe(map(toOwnerProfile));
  }

  vehicles(): Observable<OwnerCar[]> {
    return this.http
      .get<OwnerAreaVehicleDto[] | null>(`${API}/vehicles`)
      .pipe(map((list) => (list ?? []).map(toOwnerCar)));
  }

  fines(): Observable<OwnerFine[]> {
    return this.http
      .get<OwnerAreaFineDto[] | null>(`${API}/fines`)
      .pipe(map((list) => (list ?? []).map(toOwnerFine)));
  }

  /** `month` AAAA-MM; ausente = mês corrente (regra do backend). */
  payouts(month?: string): Observable<OwnerPayoutMonth> {
    const params = month ? new HttpParams().set('month', month) : undefined;
    return this.http
      .get<OwnerAreaPayoutMonthDto>(`${API}/payouts`, { params })
      .pipe(map(toOwnerPayoutMonth));
  }
}
