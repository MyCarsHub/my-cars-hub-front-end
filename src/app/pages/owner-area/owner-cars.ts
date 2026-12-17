import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { OwnerCar } from '../../types/owner-area.types';
import { fullDate } from '../../utils/owners-view';
import { carChip, carsLabel, driverContacts } from './owner-area-view';
import { OwnerPageHeader } from './owner-page-header';
import { OwnerState } from './owner-state';
import { OwnerCarInventory } from './owner-car-inventory';

interface CarRow {
  car: OwnerCar;
  chip: { tone: ReturnType<typeof carChip>['tone']; label: string };
  rentalLine: string | null;
  contacts: string[];
}

/**
 * Carros do proprietário, com o status e o aluguel atual. Do motorista, o nome; telefone, e-mail e
 * CPF mascarado só aparecem quando a locadora libera (o backend manda `null` senão).
 */
@Component({
  selector: 'app-owner-cars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup, ListRow, StatusChip, OwnerPageHeader, OwnerState, OwnerCarInventory],
  template: `
    <app-owner-page-header title="Carros" [subtitle]="subtitle()" />

    @if (loading()) {
      <app-owner-state kind="loading" />
    } @else if (error()) {
      <app-owner-state
        kind="error"
        message="Não conseguimos carregar os seus carros. Confira a conexão e tente de novo."
        (retry)="load()"
      />
    } @else if (rows().length === 0) {
      <app-owner-state
        kind="empty"
        title="Nenhum carro por aqui"
        message="Quando a locadora ligar um carro ao seu cadastro, ele aparece nesta lista."
      />
    } @else {
      <div class="grid gap-3 lg:grid-cols-2 lg:gap-4">
        @for (row of rows(); track row.car.id; let i = $index) {
          <app-list-group class="owner-rise" [style.--i]="i + 1">
            <div appListRow data-owner-car>
              <span class="t">
                <b class="owner-num">{{ row.car.plate }}</b>
                <small>{{ row.car.title }}</small>
              </span>
              <app-status-chip [tone]="row.chip.tone" size="sm">{{ row.chip.label }}</app-status-chip>
            </div>
            <div appListRow class="min-h-0! pt-0!">
              <span class="t">
                @if (row.car.rental) {
                  <small data-owner-car-driver>
                    @if (row.car.rental.driver; as driver) {
                      Com <span class="font-medium text-fg-body">{{ driver.name }}</span>
                    } @else {
                      Alugado
                    }
                    @if (row.rentalLine) {
                      <span class="owner-num"> · {{ row.rentalLine }}</span>
                    }
                  </small>
                  @for (c of row.contacts; track c) {
                    <small class="owner-num" data-owner-car-contact>{{ c }}</small>
                  }
                } @else {
                  <small>Sem aluguel agora</small>
                }
              </span>
            </div>
            <app-owner-car-inventory [vehicleId]="row.car.id" />
          </app-list-group>
        }
      </div>
    }
  `,
})
export class OwnerCars implements OnInit {
  private readonly api = inject(OwnerAreaService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  private readonly cars = signal<OwnerCar[]>([]);

  protected readonly rows = computed<CarRow[]>(() =>
    this.cars().map((car) => ({
      car,
      chip: carChip(car.status),
      rentalLine: car.rental?.startDate ? `desde ${fullDate(car.rental.startDate)}` : null,
      contacts: driverContacts(car.rental?.driver ?? null),
    })),
  );
  protected readonly subtitle = computed(() => {
    if (this.loading() || this.error()) return 'Seus carros na locadora.';
    const total = this.cars().length;
    const rented = this.cars().filter((c) => c.rental !== null).length;
    return total === 0 ? 'Seus carros na locadora.' : `${carsLabel(total)} · ${rented} alugado${rented === 1 ? '' : 's'}`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.api
      .vehicles()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cars) => {
          this.cars.set(cars);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}
