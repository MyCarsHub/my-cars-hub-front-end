import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  FineLookupSettings,
  FineLookupSettingsUpdate,
} from '../types/fine-lookup-settings.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

const BASE = `${environment.apiUrl}/companies/current/fine-lookup-settings`;

/**
 * Consulta automática de multas da empresa corrente (FEAT-0594).
 *
 * A leitura leva `OWNED_HTTP_ERRORS`: o cartão da página Multas é dono do desfecho e some
 * em silêncio quando a leitura falha, sem toast por cima da lista. O `PUT` fica de fora do
 * token: um 403 de escrita continua virando o toast genérico, e o 400 de campo chega intacto
 * para a folha ler o `code`.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupSettingsService {
  private readonly http = inject(HttpClient);

  get(): Observable<FineLookupSettings> {
    return this.http.get<FineLookupSettings>(BASE, {
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  /** `context`: `ownedErrors()` quando a tela mostra ela mesma a falha, uma vez só. */
  update(body: FineLookupSettingsUpdate, context?: HttpContext): Observable<FineLookupSettings> {
    return this.http.put<FineLookupSettings>(BASE, body, context ? { context } : undefined);
  }
}
