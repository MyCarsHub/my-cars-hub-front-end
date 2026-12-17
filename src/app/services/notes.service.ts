import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  NOTE_PAGE_MAX,
  NOTE_SEARCH_MAX,
  NoteCalendarDay,
  NoteDto,
  NoteEventDto,
  NoteFilters,
  NoteLinkType,
  NoteMoveRequest,
  NotePriority,
  NoteRequest,
  NoteStatus,
} from '../types/note.types';
import { PagedResponse } from '../types/paged.types';

const BASE = `${environment.apiUrl}/notes`;

/** Página vazia: o envelope que a tela recebe quando o servidor manda campos ausentes. */
function normalizePage(res: Partial<PagedResponse<NoteDto>> | null): PagedResponse<NoteDto> {
  return {
    content: res?.content ?? [],
    page: res?.page ?? 0,
    size: res?.size ?? 0,
    total: res?.total ?? 0,
  };
}

/**
 * Anotações da locadora (`/v1/notes`). Sem cache: cada tela pede o que mostra, e o servidor
 * é a fonte. `DELETE` arquiva (a nota e o histórico ficam no banco).
 */
@Injectable({ providedIn: 'root' })
export class NotesService {
  private readonly http = inject(HttpClient);

  /** Só manda o que foi escolhido; busca aparada e cortada no limite do servidor. */
  toParams(filters: NoteFilters): HttpParams {
    let params = new HttpParams()
      .set('page', String(filters.page ?? 0))
      .set('size', String(Math.min(filters.size ?? 50, NOTE_PAGE_MAX)));
    const q = filters.q?.trim().slice(0, NOTE_SEARCH_MAX);
    const optional: Array<[string, string | null | undefined]> = [
      ['dateField', filters.dateField],
      ['from', filters.from],
      ['to', filters.to],
      ['status', filters.status],
      ['kind', filters.kind],
      ['linkType', filters.linkType],
      ['linkId', filters.linkId],
      ['q', q],
    ];
    for (const [key, value] of optional) {
      if (value) params = params.set(key, value);
    }
    if (filters.archived) params = params.set('archived', 'true');
    return params;
  }

  list(filters: NoteFilters = {}): Observable<PagedResponse<NoteDto>> {
    return this.http
      .get<PagedResponse<NoteDto>>(BASE, { params: this.toParams(filters) })
      .pipe(map(normalizePage));
  }

  forEntity(
    linkType: NoteLinkType,
    linkId: string,
    size = 5,
  ): Observable<PagedResponse<NoteDto>> {
    const params = new HttpParams().set('page', '0').set('size', String(Math.min(size, NOTE_PAGE_MAX)));
    return this.http
      .get<PagedResponse<NoteDto>>(`${BASE}/entity/${linkType}/${encodeURIComponent(linkId)}`, { params })
      .pipe(map(normalizePage));
  }

  /** `month` = `yyyy-MM`. Só dias com ao menos uma nota. */
  calendar(month: string): Observable<NoteCalendarDay[]> {
    const params = new HttpParams().set('month', month);
    return this.http
      .get<NoteCalendarDay[] | null>(`${BASE}/calendar`, { params })
      .pipe(map((days) => days ?? []));
  }

  /** Mais antigo primeiro. */
  history(id: string): Observable<NoteEventDto[]> {
    return this.http
      .get<NoteEventDto[] | null>(`${BASE}/${encodeURIComponent(id)}/history`)
      .pipe(map((events) => events ?? []));
  }

  create(body: NoteRequest): Observable<NoteDto> {
    const payload: NoteRequest = {
      title: body.title,
      body: body.body,
      kind: body.kind,
      dueDate: body.dueDate,
      linkType: body.linkType,
      linkId: body.linkId,
    };
    return this.http.post<NoteDto>(BASE, payload);
  }

  /** `modifiedAt` é o da nota carregada: o servidor responde 409 se outra pessoa mudou antes. */
  update(id: string, body: NoteRequest): Observable<NoteDto> {
    return this.http.put<NoteDto>(`${BASE}/${encodeURIComponent(id)}`, body);
  }

  setStatus(id: string, status: NoteStatus): Observable<NoteDto> {
    return this.http.patch<NoteDto>(`${BASE}/${encodeURIComponent(id)}/status`, { status });
  }

  archive(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/${encodeURIComponent(id)}`);
  }

  /** Fecha a nota com a conclusão (1 a 2000 caracteres): status DONE + `resolution`. */
  resolve(id: string, conclusion: string): Observable<NoteDto> {
    return this.http.post<NoteDto>(`${BASE}/${encodeURIComponent(id)}/resolve`, { conclusion });
  }

  /** Volta a pendente; a conclusão sai da nota e fica no histórico. */
  reopen(id: string): Observable<NoteDto> {
    return this.http.post<NoteDto>(`${BASE}/${encodeURIComponent(id)}/reopen`, {});
  }

  /** Mesmo efeito do `DELETE`, devolvendo a nota arquivada. */
  archiveNote(id: string): Observable<NoteDto> {
    return this.http.post<NoteDto>(`${BASE}/${encodeURIComponent(id)}/archive`, {});
  }

  /** Devolve a nota ao topo da lista. */
  unarchive(id: string): Observable<NoteDto> {
    return this.http.post<NoteDto>(`${BASE}/${encodeURIComponent(id)}/unarchive`, {});
  }

  setPriority(id: string, priority: NotePriority): Observable<NoteDto> {
    return this.http.patch<NoteDto>(`${BASE}/${encodeURIComponent(id)}/priority`, { priority });
  }

  /** Arrastar. 409 = a ordem dos vizinhos mudou no servidor: recarregue a lista. */
  move(id: string, body: NoteMoveRequest): Observable<NoteDto> {
    const payload: NoteMoveRequest = {
      beforeId: body.beforeId,
      afterId: body.afterId,
      ...(body.priority ? { priority: body.priority } : {}),
    };
    return this.http.post<NoteDto>(`${BASE}/${encodeURIComponent(id)}/move`, payload);
  }
}
