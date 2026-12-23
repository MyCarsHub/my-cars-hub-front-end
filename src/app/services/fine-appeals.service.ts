import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { Fine } from '../types/fine.types';
import type {
  DecideFineAppealRequest,
  FineAppealDocument,
  FineAppealDocumentUrl,
  FineAppealRequest,
} from '../types/fine-appeal.types';
import { ownedErrors } from './http-errors.context';

const BASE = `${environment.apiUrl}/fines`;

/**
 * V211 — recursos da multa (FEAT-0674/0675). Toda escrita do recurso devolve o detalhe da multa;
 * os arquivos devolvem o próprio arquivo (ou nada, ao remover).
 */
@Injectable({ providedIn: 'root' })
export class FineAppealsService {
  private readonly http = inject(HttpClient);

  private appeals(fineId: string): string {
    return `${BASE}/${fineId}/appeals`;
  }

  // `ownedErrors()`: a falha destas escritas aparece no aviso da própria folha, sem outro toast.
  file(fineId: string, payload: FineAppealRequest): Observable<Fine> {
    return this.http.post<Fine>(this.appeals(fineId), payload, { context: ownedErrors() });
  }

  update(fineId: string, appealId: string, payload: FineAppealRequest): Observable<Fine> {
    return this.http.put<Fine>(`${this.appeals(fineId)}/${appealId}`, payload, { context: ownedErrors() });
  }

  decide(fineId: string, appealId: string, payload: DecideFineAppealRequest): Observable<Fine> {
    return this.http.put<Fine>(`${this.appeals(fineId)}/${appealId}/result`, payload, { context: ownedErrors() });
  }

  /** Só enquanto aguarda a resposta; uma multa Recorrida volta para Em aberto. */
  remove(fineId: string, appealId: string): Observable<Fine> {
    return this.http.delete<Fine>(`${this.appeals(fineId)}/${appealId}`, { context: ownedErrors() });
  }

  /**
   * Multipart, campo `file`. Sem progresso de envio: o app usa `withFetch()`, que não emite
   * `UploadProgress` (ver `DocumentsCard`).
   */
  uploadDocument(
    fineId: string,
    appealId: string,
    file: File,
    context?: HttpContext,
  ): Observable<FineAppealDocument> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<FineAppealDocument>(`${this.appeals(fineId)}/${appealId}/documents`, form, { context });
  }

  /** URL de vida curta: pedir uma nova a cada abertura, nunca guardar. */
  documentSignedUrl(
    fineId: string,
    appealId: string,
    documentId: string,
  ): Observable<FineAppealDocumentUrl> {
    return this.http.get<FineAppealDocumentUrl>(
      `${this.appeals(fineId)}/${appealId}/documents/${documentId}/signed-url`,
    );
  }

  deleteDocument(fineId: string, appealId: string, documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.appeals(fineId)}/${appealId}/documents/${documentId}`);
  }
}
