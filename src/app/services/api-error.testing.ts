import { HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';

/** O 403 que o backend escreve (`StaffScopeFilter`) quando a permissão da pessoa não cobre a rota. */
export function staffNoAccess(): Observable<never> {
  const error = { code: 'STAFF_SCOPE_FORBIDDEN', message: 'Seu acesso não inclui esta área.' };
  return throwError(() => new HttpErrorResponse({ status: 403, error }));
}
