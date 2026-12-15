import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { environment } from '../../environments/environment';
import { PagedResponse } from '../types/paged.types';

/** O mínimo de um carro para a frase do passo 4 ("… e o Fiat Mobi ABC-1D23 …"). */
export interface OnboardingPathVehicle {
  readonly brand: string | null;
  readonly model: string | null;
  readonly plate: string | null;
}

/**
 * Onde a empresa está no caminho de 4 passos (onboarding v2, 07/12): 1. Criar sua conta,
 * 2. Cadastrar o 1º carro, 3. Cadastrar o 1º motorista, 4. Criar o 1º aluguel. O passo 1 já
 * está feito para quem chega a qualquer tela da empresa, então só os outros três são medidos.
 */
export interface OnboardingPathStatus {
  readonly hasVehicle: boolean;
  readonly hasDriver: boolean;
  /** Quantos aluguéis a empresa tem: o cartão de "caminho completo" só sai no PRIMEIRO. */
  readonly rentals: number;
  /** O primeiro carro da lista, quando há: entra na frase do passo 4. */
  readonly firstVehicle: OnboardingPathVehicle | null;
  /** O nome do primeiro motorista da lista, quando há: entra na frase do passo 4. */
  readonly firstDriverName: string | null;
  /** O id do primeiro carro (não vendido): o "Criar aluguel" do passo 4 já abre com ele. */
  readonly firstVehicleId: string | null;
  /** O id do primeiro motorista: o "Criar aluguel" do passo 4 já abre com ele. */
  readonly firstDriverId: string | null;
}

/**
 * Lê o caminho com três listas de uma linha (`size=1`), em paralelo. Não passa pelos serviços
 * das listas (`VehiclesService`, `RentalService`…) de propósito: eles guardam a página carregada
 * em sinais, e esta leitura não pode trocar o que a lista mostra.
 *
 * Carro vendido conta como carro (a mesma regra do gate do 1º carro, `FleetActivationService`):
 * com a lista operacional vazia, uma segunda consulta (`sold=true`) responde.
 *
 * Erro em qualquer uma das três → `null`: o cartão de próximo passo é ajuda, nunca bloqueio.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingPathService {
  private readonly http = inject(HttpClient);

  status(): Observable<OnboardingPathStatus | null> {
    const vehicles$ = this.first<{
      id?: string | null;
      brand?: string | null;
      model?: string | null;
      plate?: string | null;
    }>('vehicles').pipe(
      switchMap((res) => {
        const item = res.content?.[0];
        if ((res.total ?? 0) > 0) {
          const vehicle: OnboardingPathVehicle | null = item
            ? { brand: item.brand ?? null, model: item.model ?? null, plate: item.plate ?? null }
            : null;
          return of({ has: true, first: vehicle, firstId: item?.id ?? null });
        }
        return this.first<unknown>('vehicles', true).pipe(
          map((sold) => ({ has: (sold.total ?? 0) > 0, first: null, firstId: null })),
        );
      }),
    );
    const drivers$ = this.first<{ id?: string | null; name?: string | null }>('drivers');
    const rentals$ = this.first<unknown>('rentals');

    return forkJoin([vehicles$, drivers$, rentals$]).pipe(
      map(([vehicles, drivers, rentals]): OnboardingPathStatus => ({
        hasVehicle: vehicles.has,
        hasDriver: (drivers.total ?? 0) > 0,
        rentals: rentals.total ?? 0,
        firstVehicle: vehicles.first,
        firstDriverName: drivers.content?.[0]?.name ?? null,
        firstVehicleId: vehicles.firstId,
        firstDriverId: drivers.content?.[0]?.id ?? null,
      })),
      catchError(() => of(null)),
    );
  }

  private first<T>(
    resource: 'vehicles' | 'drivers' | 'rentals',
    sold = false,
  ): Observable<PagedResponse<T>> {
    let params = new HttpParams().set('size', '1');
    if (sold) params = params.set('sold', 'true');
    return this.http.get<PagedResponse<T>>(`${environment.apiUrl}/${resource}`, { params });
  }
}
