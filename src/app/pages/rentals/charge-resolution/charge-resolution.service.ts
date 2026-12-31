import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ownedErrors } from '../../../services/http-errors.context';
import type { ChargeResolutionRequest } from '../../../types/charge-resolution.types';
import type { RentalChargeDto } from '../../../types/rental.types';

/** "Resolver parcela" of an ended rental. The screen tells its own errors. */
@Injectable({ providedIn: 'root' })
export class ChargeResolutionService {
  private readonly http = inject(HttpClient);

  /** The same answer twice (double tap) gives the charge back as it is. */
  resolve(
    rentalId: string,
    chargeId: string,
    body: ChargeResolutionRequest,
  ): Observable<RentalChargeDto> {
    return this.http.post<RentalChargeDto>(this.url(rentalId, chargeId), body, {
      context: ownedErrors(),
    });
  }

  undo(rentalId: string, chargeId: string): Observable<RentalChargeDto> {
    return this.http.delete<RentalChargeDto>(this.url(rentalId, chargeId), {
      context: ownedErrors(),
    });
  }

  private url(rentalId: string, chargeId: string): string {
    return `${environment.apiUrl}/rentals/${rentalId}/charges/${chargeId}/resolution`;
  }
}
