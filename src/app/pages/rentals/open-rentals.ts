import { DestroyRef, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import type { RentalListItemDto, RentalStatus } from '../../types/rental.types';
import type { RentalService } from './rental.service';

/** O teto do servidor por página. */
const PAGE = 100;

/** Todos os aluguéis de um status, em quantas páginas forem. */
function everyPage(
  service: Pick<RentalService, 'list'>,
  status: RentalStatus,
): Observable<readonly RentalListItemDto[]> {
  const page = (n: number) => service.list({ status, page: n, size: PAGE }, { apart: true });
  return page(0).pipe(
    switchMap((first) => {
      const more = Math.ceil((first.total ?? 0) / PAGE) - 1;
      if (more < 1) return of(first.content ?? []);
      const rest = Array.from({ length: more }, (_, i) => page(i + 1));
      return forkJoin(rest).pipe(
        map((pages) => [first, ...pages].flatMap((answer) => answer.content ?? [])),
      );
    }),
  );
}

/**
 * Quem está com qual carro agora, para as listas de Veículos e de Motoristas: a lista de cada um não
 * diz. O ativo vence o reservado. Falhou, a linha fica sem esse dado; nada mais para. Crie num
 * contexto de injeção.
 */
export class OpenRentals {
  private readonly rows = signal<readonly RentalListItemDto[]>([]);
  private request = new Subscription();
  private readonly life = inject(DestroyRef);

  readonly byVehicle = computed(() => this.index((r) => r.vehicleId));
  readonly byDriver = computed(() => this.index((r) => r.driverId));

  constructor() {
    this.life.onDestroy(() => this.request.unsubscribe());
  }

  load(service: Pick<RentalService, 'list'>): void {
    if (this.life.destroyed) return;
    this.request.unsubscribe();
    const read = (status: RentalStatus) =>
      everyPage(service, status).pipe(catchError(() => of<readonly RentalListItemDto[]>([])));
    this.request = forkJoin([read('RESERVED'), read('ACTIVE')]).subscribe(([reserved, active]) =>
      // Do que começa por último ao que começa antes: no índice fica o próximo a sair.
      this.rows.set(
        [...reserved].sort((a, b) => b.startDate.localeCompare(a.startDate)).concat(active),
      ),
    );
  }

  private index(
    key: (rental: RentalListItemDto) => string,
  ): ReadonlyMap<string, RentalListItemDto> {
    return new Map(this.rows().map((rental) => [key(rental), rental]));
  }
}
