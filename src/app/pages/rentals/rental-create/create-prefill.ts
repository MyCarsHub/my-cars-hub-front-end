import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ParamMap } from '@angular/router';
import { catchError, defer, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { VehiclesService } from '../../../services/vehicles.service';
import { DriverListItem } from '../../../types/driver.types';
import { VehicleListItem } from '../../../types/vehicle.types';
import { driverLostPhrase, vehicleLostPhrase } from '../rental-readiness';
import { maskKm } from './cards/terms-rules';
import { createRentalForm } from './create-form';

type CreateForm = ReturnType<typeof createRentalForm>;
type Choice = { driverId?: string; vehicleId?: string };

/**
 * `?vehicleId=` (página do carro, cartão do caminho) e `?driverId=` (detalhe do motorista,
 * cartão do caminho): quem chega por esses links já encontra a escolha feita.
 */
export function queryChoices(params: ParamMap | null | undefined): Choice {
  const out: Choice = {};
  const vehicleId = params?.get('vehicleId');
  const driverId = params?.get('driverId');
  if (vehicleId) out.vehicleId = vehicleId;
  if (driverId) out.driverId = driverId;
  return out;
}

/**
 * Com um único motorista (ou carro) que pode ser alugado, ele já vem escolhido. Só preenche o
 * campo vazio: a escolha do link, do rascunho ou do usuário nunca é trocada. Suspenso, carro
 * parado e quem já está num aluguel aberto não contam (são as mesmas travas da lista).
 */
export function soleChoices(
  current: { driverId: string; vehicleId: string },
  drivers: readonly DriverListItem[],
  vehicles: readonly VehicleListItem[],
): Choice {
  const out: Choice = {};
  const okDrivers = drivers.filter((d) => !driverLostPhrase(d.status) && !d.openRental);
  const okVehicles = vehicles.filter(
    (c) => !vehicleLostPhrase(c.status) && !c.openRental && !c.sold,
  );
  if (!current.driverId && drivers.length === 1 && okDrivers.length === 1) {
    out.driverId = okDrivers[0].id;
  }
  if (!current.vehicleId && vehicles.length === 1 && okVehicles.length === 1) {
    out.vehicleId = okVehicles[0].id;
  }
  return out;
}

/**
 * "Km do carro na retirada" nasce do hodômetro do carro escolhido (o cadastro do carro já o
 * pede). Segue a troca de carro enquanto o campo estiver vazio ou com o valor que veio daqui;
 * o que o usuário digitou fica. Erro ao ler o carro: o campo fica como está, para digitar.
 * Chamar no construtor (contexto de injeção).
 */
export function followVehicleOdometer(form: CreateForm, apply: (fn: () => void) => void): void {
  const vehicles = inject(VehiclesService);
  const destroyRef = inject(DestroyRef);
  let lastAuto = '';
  form.controls.vehicleId.valueChanges
    .pipe(
      distinctUntilChanged(),
      switchMap((id) =>
        id
          ? defer(() => vehicles.getOne(id)).pipe(
              map((car) => car.hodometer),
              catchError(() => of(null)),
            )
          : of(null),
      ),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((hodometer) => {
      // Hodômetro opcional (auditoria 15/12, #14): vazio ou 0 não preenche nada.
      if (hodometer === null || hodometer === undefined || hodometer <= 0) return;
      const km = form.controls.initialKm;
      if (km.value.trim() !== '' && km.value !== lastAuto) return;
      const raw = String(Math.trunc(hodometer));
      lastAuto = maskKm(raw, raw.length).value;
      apply(() => km.setValue(lastAuto));
    });
}
