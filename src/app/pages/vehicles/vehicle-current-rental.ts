import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';

import { ApiErrorService } from '../../services/api-error.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import { RentalListItemDto, RentalResponseDto } from '../../types/rental.types';
import { Vehicle } from '../../types/vehicle.types';
import { RentalVisit } from '../../services/rental-visit';
import { RentalService } from '../rentals/rental.service';
import {
  SinistroRecord,
  VehicleHero,
  earliestStart,
  idleHero,
  latestEnd,
  rentedHero,
  sinistroHero,
} from './vehicle-page.model';

/**
 * O que está acontecendo com o carro agora (alugado, reservado, parado, sinistro): as leituras e o
 * cartão pintado que sai delas. Só GET. Criado pela página, no contexto de injeção dela.
 */
export class VehicleCurrentRental {
  private readonly vehiclesService = inject(VehiclesService);
  private readonly rentalService = inject(RentalService);
  private readonly incidentsService = inject(VehicleIncidentsService);
  private readonly apiErrors = inject(ApiErrorService);

  private readonly active = signal<RentalListItemDto | null>(null);
  private readonly detail = signal<RentalResponseDto | null>(null);
  private readonly reserved = signal<RentalListItemDto | null>(null);
  /** `null`: nenhum concluído. `undefined`: não deu para saber. */
  private readonly lastEnd = signal<string | null | undefined>(undefined);
  /** O registro aberto em Sinistros, só lido com o carro em SINISTRO. */
  private readonly sinistroRecord = signal<SinistroRecord | null>(null);
  private readonly unread = signal(false);
  private readonly reading = signal(true);

  readonly failed = this.unread.asReadonly();
  readonly loading = this.reading.asReadonly();
  /** Só `ready` permite dizer que não há aluguel. */
  readonly state = computed(() => {
    if (this.reading()) return 'loading';
    return this.unread() ? 'failed' : 'ready';
  });

  readonly hero = computed<VehicleHero | null>(() => {
    const v = this.vehicle();
    if (!v) return null;
    const rental = this.active();
    if (rental) return rentedHero(rental, this.detail());
    const reserved = this.reserved();
    // Vendido e sem aluguel: o bloco da venda já diz tudo.
    if (v.sale && !reserved) return null;
    const rentals = { vehicleId: v.id, lastEnd: this.lastEnd(), reserved, failed: this.unread() };
    if (!v.sale && v.status === 'SINISTRO') return sinistroHero(rentals, this.sinistroRecord());
    return idleHero(v.sale ? 'AVAILABLE' : v.status, rentals);
  });

  constructor(
    private readonly visit: RentalVisit,
    private readonly vehicle: Signal<Vehicle | null>,
  ) {
    visit.startsOver(
      this.active,
      this.detail,
      this.reserved,
      this.lastEnd,
      this.sinistroRecord,
      this.unread,
      this.reading,
    );
  }

  /** O aluguel ativo e o detalhe dele, ou reserva e último concluído do carro parado. */
  load(vehicleId: string): void {
    this.reading.set(true);
    this.vehiclesService
      .listRentals(vehicleId, 'ACTIVE', 1)
      .pipe(this.visit.whileOpen())
      .subscribe({
        next: (res) => {
          const active = res.content?.[0] ?? null;
          this.active.set(active);
          if (active) this.loadDetail(active.id);
          else this.loadIdle(vehicleId);
        },
        error: (err: HttpErrorResponse) => this.onFailed(err),
      });
  }

  private loadDetail(rentalId: string): void {
    this.rentalService
      .getById(rentalId)
      .pipe(this.visit.whileOpen())
      .subscribe({
        next: (detail) => {
          this.detail.set(detail);
          this.reading.set(false);
        },
        error: (err: HttpErrorResponse) => this.onFailed(err),
      });
  }

  private loadIdle(vehicleId: string): void {
    forkJoin({
      reserved: this.vehiclesService.listRentals(vehicleId, 'RESERVED', 100),
      completed: this.vehiclesService.listRentals(vehicleId, 'COMPLETED', 100),
    })
      .pipe(this.visit.whileOpen())
      .subscribe({
        next: ({ reserved, completed }) => {
          this.reserved.set(earliestStart(reserved.content ?? []));
          this.lastEnd.set(latestEnd(completed.content ?? []));
          this.reading.set(false);
        },
        error: (err: HttpErrorResponse) => this.onFailed(err),
      });
  }

  /**
   * O texto, a data e o aluguel do Sinistro. Falhar aqui não é erro da página: o bloco
   * continua dizendo que o carro está fora da frota, só sem citar o registro.
   */
  loadSinistro(vehicleId: string): void {
    this.incidentsService
      .latestOpenForVehicle(vehicleId)
      .pipe(this.visit.whileOpen())
      .subscribe({
        next: (incident) =>
          this.sinistroRecord.set(
            incident
              ? {
                  note: incident.description,
                  occurredAt: incident.occurredAt,
                  rentalId: incident.rentalId,
                }
              : null,
          ),
        error: (err: HttpErrorResponse) => this.apiErrors.claim(err),
      });
  }

  /** O hero diz que não leu; o aluguel em si não mudou, então nada de banner vermelho. */
  private onFailed(err: HttpErrorResponse): void {
    this.apiErrors.claim(err);
    this.unread.set(true);
    this.reading.set(false);
  }
}
