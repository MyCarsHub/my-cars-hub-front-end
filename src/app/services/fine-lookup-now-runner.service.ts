import { Injectable, inject } from '@angular/core';
import { Observable, ReplaySubject, Subject, finalize } from 'rxjs';
import { FineManualLookupResult } from '../types/fine-lookup.types';
import { FineLookupService } from './fine-lookup.service';

/** Uma busca terminou, com resultado ou com erro. */
export interface FineLookupNowSettled {
  vehicleId: string;
  result: FineManualLookupResult | null;
  error: unknown;
}

/**
 * FEAT-0617 — dono do "Buscar agora" em voo. A folha promete "Pode fechar. O resultado aparece
 * na lista e no sino": por isso o POST não vive na folha. Ele corre aqui, fora do ciclo de
 * vida dela, e quem estiver na tela (o card do carro, a lista) ouve `settled` e relê.
 *
 * Um carro tem no máximo uma busca em voo: um segundo pedido do mesmo carro recebe a mesma.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupNowRunner {
  private readonly api = inject(FineLookupService);
  private readonly inFlight = new Map<string, ReplaySubject<FineManualLookupResult>>();
  private readonly settledSubject = new Subject<FineLookupNowSettled>();

  /** Toda busca que terminou, de qualquer carro. */
  readonly settled: Observable<FineLookupNowSettled> = this.settledSubject.asObservable();

  isRunning(vehicleId: string): boolean {
    return this.inFlight.has(vehicleId);
  }

  /** Dispara (ou reaproveita) a busca do carro. Cancelar a inscrição não cancela a busca. */
  run(vehicleId: string): Observable<FineManualLookupResult> {
    const running = this.inFlight.get(vehicleId);
    if (running) return running.asObservable();
    const subject = new ReplaySubject<FineManualLookupResult>(1);
    this.inFlight.set(vehicleId, subject);
    this.api
      .lookupNow(vehicleId)
      // Libera o carro em qualquer fim (valor, erro ou fim sem valor): nunca fica "em voo".
      .pipe(finalize(() => this.inFlight.delete(vehicleId)))
      .subscribe({
        next: (result) => {
          this.inFlight.delete(vehicleId);
          subject.next(result);
          subject.complete();
          this.settledSubject.next({ vehicleId, result, error: null });
        },
        error: (error: unknown) => {
          this.inFlight.delete(vehicleId);
          subject.error(error);
          this.settledSubject.next({ vehicleId, result: null, error });
        },
        complete: () => subject.complete(),
      });
    return subject.asObservable();
  }
}
