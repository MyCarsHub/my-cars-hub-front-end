import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, Subject, expand, map, reduce, tap } from 'rxjs';

import { environment } from '../../environments/environment';
import { Expense, ExpenseRequest } from '../types/expense.types';
import { PagedResponse } from '../types/paged.types';

const BASE = `${environment.apiUrl}/expenses`;

/** O back-end limita a página a 100. */
export const EXPENSES_PAGE_SIZE = 100;
/** Trava de segurança: 5.000 gastos num só mês já é erro de uso, não volume. */
const MAX_PAGES = 50;

/**
 * Gastos (`/v1/expenses`). Sem cache de propósito: o estado mora no componente, então não há
 * o que vazar na troca de empresa.
 */
@Injectable({ providedIn: 'root' })
export class ExpensesService {
  private readonly http = inject(HttpClient);
  private readonly undone = new Subject<void>();
  /** A gasto undone away from its list: the list on screen reads again, where it is. */
  readonly undone$ = this.undone.asObservable();

  /** UMA página de um mês `yyyy-MM`; com `vehicleId`, só os gastos daquele veículo. */
  page(month: string, page: number, vehicleId?: string): Observable<PagedResponse<Expense>> {
    let params = new HttpParams()
      .set('month', month)
      .set('page', String(page))
      .set('size', String(EXPENSES_PAGE_SIZE));
    if (vehicleId) params = params.set('vehicleId', vehicleId);
    return this.http.get<PagedResponse<Expense>>(BASE, { params });
  }

  /**
   * O mês INTEIRO, página a página: os totais do topo (valor do mês, maior categoria, da
   * locadora toda) só são verdade com todos os lançamentos, não com a primeira página.
   */
  listMonth(month: string, vehicleId?: string): Observable<Expense[]> {
    return this.page(month, 0, vehicleId).pipe(
      expand((res) => {
        const next = res.page + 1;
        const more = next < MAX_PAGES && next * res.size < res.total;
        return more ? this.page(month, next, vehicleId) : EMPTY;
      }),
      map((res) => res.content ?? []),
      reduce((all, chunk) => all.concat(chunk), [] as Expense[]),
    );
  }

  getOne(id: string): Observable<Expense> {
    return this.http.get<Expense>(`${BASE}/${id}`);
  }

  create(payload: ExpenseRequest): Observable<Expense> {
    return this.http.post<Expense>(BASE, payload);
  }

  update(id: string, payload: ExpenseRequest): Observable<Expense> {
    return this.http.put<Expense>(`${BASE}/${id}`, payload);
  }

  remove(id: string, context?: HttpContext): Observable<void> {
    return this.http
      .delete(`${BASE}/${id}`, { responseType: 'text', context })
      .pipe(map(() => void 0));
  }

  /** `remove` for the "Desfazer" of a new gasto: once the server confirms, `undone$` tells. */
  undo(id: string, context?: HttpContext): Observable<void> {
    return this.remove(id, context).pipe(tap(() => this.undone.next()));
  }
}
