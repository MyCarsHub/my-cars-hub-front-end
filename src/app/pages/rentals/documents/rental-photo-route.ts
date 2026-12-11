import { Injectable, Signal, WritableSignal, inject, signal } from '@angular/core';
import { InspectionsService } from '../../../services/inspections.service';
import { TenantResetRegistry } from '../../../services/tenant-reset.registry';
import {
  RENTAL_PHOTO_ANGLES,
  RentalPhotoAngle,
  RentalPhotoDto,
  carPhotoAnglesFor,
} from '../../../types/rental.types';
import type { InspectionPhotoSet } from '../../../types/inspection.types';
import { angleLabel } from '../../inspections/angle-label';

/** Um ângulo do roteiro do veículo: a chave da API e o nome que a pessoa lê. */
export interface RouteAngle {
  readonly value: RentalPhotoAngle;
  readonly label: string;
}

/**
 * O roteiro de fotos do veículo do aluguel (retirada/devolução).
 *
 * `motorcycle` separa os dois mundos: o CARRO conta pelo número de fotos sobre o roteiro de
 * carro ({@link routeForPhotos}); só a MOTO conta pelo próprio roteiro.
 */
export interface PhotoRoute {
  readonly motorcycle: boolean;
  readonly required: readonly RouteAngle[];
  readonly optional: readonly RouteAngle[];
}

/** O roteiro de antes: carro, e a reserva quando o servidor não respondeu o tipo. */
export const CAR_ROUTE: PhotoRoute = {
  motorcycle: false,
  required: RENTAL_PHOTO_ANGLES,
  optional: [],
};

/** A resposta de `photo-set` no formato do card. Carro vira o {@link CAR_ROUTE} de sempre. */
export function routeFromPhotoSet(set: InspectionPhotoSet): PhotoRoute {
  if (set.vehicleType !== 'MOTORCYCLE') return CAR_ROUTE;
  const toRoute = (a: { angle: RentalPhotoAngle; label: string }): RouteAngle => ({
    value: a.angle,
    label: a.label,
  });
  return {
    motorcycle: true,
    required: set.required.map(toRoute),
    optional: set.optional.map(toRoute),
  };
}

/**
 * As fotos cujo ângulo NÃO está no roteiro (ex.: veículo que virou moto depois de fotos de
 * carro). Nunca somem: vão para o FIM, na ordem em que vieram — o mesmo que o laudo do
 * servidor faz.
 */
export function anglesOutsideRoute(
  route: PhotoRoute,
  photos: readonly RentalPhotoDto[],
): RouteAngle[] {
  const known = new Set<string>([...route.required, ...route.optional].map((a) => a.value));
  const out: RouteAngle[] = [];
  for (const photo of photos) {
    if (known.has(photo.angle)) continue;
    known.add(photo.angle);
    out.push({ value: photo.angle, label: angleLabel(photo.angle) });
  }
  return out;
}

/**
 * O roteiro de UM lado (retirada ou devolução), pelas fotos dele.
 *
 * CARRO: o aluguel não guarda o próprio roteiro. Um lado com foto de antes das diagonais
 * (`beforeDiagonals`, marcada pela V186) e nenhuma diagonal fica nos 14 de antes, sem as 4
 * como faltando — decisão do dono de 2026-12-11, a mesma regra do laudo no servidor
 * ({@link carPhotoAnglesFor}). Lado novo pede as 18, com ou sem laudo. MOTO: o roteiro do
 * servidor, sem mudança.
 */
export function routeForPhotos(route: PhotoRoute, photos: readonly RentalPhotoDto[]): PhotoRoute {
  if (route.motorcycle) return route;
  const required = carPhotoAnglesFor(
    photos.map((p) => p.angle),
    photos.some((p) => p.beforeDiagonals === true),
  );
  return required === route.required ? route : { ...route, required };
}

/**
 * "N de total" das fotos de um lado (retirada ou devolução).
 *
 * CARRO: todas as fotos sobre o roteiro do lado ({@link routeForPhotos}: 18, ou 14 num lado
 * de antes das diagonais). MOTO: só as obrigatórias com foto, sobre as obrigatórias do
 * roteiro; opcional nunca conta nem falta.
 */
export function routeProgress(
  route: PhotoRoute,
  photos: readonly RentalPhotoDto[],
): { readonly done: number; readonly total: number } {
  if (!route.motorcycle) {
    return { done: photos.length, total: routeForPhotos(route, photos).required.length };
  }
  const taken = new Set<string>(photos.map((p) => p.angle));
  return {
    done: route.required.filter((a) => taken.has(a.value)).length,
    total: route.required.length,
  };
}

interface Entry {
  readonly route: WritableSignal<PhotoRoute>;
  readonly failed: WritableSignal<boolean>;
  loading: boolean;
  loaded: boolean;
}

/**
 * Roteiro de fotos por veículo, UMA leitura de `photo-set` para o checklist e para os dois
 * cards (retirada e devolução).
 *
 * Começa no roteiro de CARRO e só troca quando o servidor diz moto: o carro nunca depende
 * desta chamada — se ela falha, ele continua exatamente como antes. A falha fica exposta em
 * `failed` para o card oferecer "Tentar novamente" (uma moto não pode ficar no roteiro de
 * carro sem aviso).
 */
@Injectable({ providedIn: 'root' })
export class RentalPhotoRouteService {
  private readonly inspections = inject(InspectionsService);
  private readonly entries = new Map<string, Entry>();
  private static readonly NONE: Signal<boolean> = signal(false).asReadonly();
  private static readonly CAR: Signal<PhotoRoute> = signal(CAR_ROUTE).asReadonly();

  constructor() {
    // Troca de empresa: o veículo da outra empresa não vale aqui.
    inject(TenantResetRegistry).register(() => this.entries.clear());
  }

  route(vehicleId: string | null): Signal<PhotoRoute> {
    return vehicleId ? this.entry(vehicleId).route.asReadonly() : RentalPhotoRouteService.CAR;
  }

  failed(vehicleId: string | null): Signal<boolean> {
    return vehicleId ? this.entry(vehicleId).failed.asReadonly() : RentalPhotoRouteService.NONE;
  }

  /** Lê o roteiro do veículo (uma vez; `force` relê depois de uma falha). */
  load(vehicleId: string | null, force = false): void {
    if (!vehicleId) return;
    const entry = this.entry(vehicleId);
    if (entry.loading || (entry.loaded && !force)) return;
    entry.loading = true;
    entry.failed.set(false);
    this.inspections.photoSet(vehicleId).subscribe({
      next: (set) => {
        entry.loading = false;
        entry.loaded = true;
        entry.route.set(routeFromPhotoSet(set));
      },
      error: () => {
        entry.loading = false;
        entry.failed.set(true);
      },
    });
  }

  private entry(vehicleId: string): Entry {
    let entry = this.entries.get(vehicleId);
    if (!entry) {
      entry = {
        route: signal<PhotoRoute>(CAR_ROUTE),
        failed: signal(false),
        loading: false,
        loaded: false,
      };
      this.entries.set(vehicleId, entry);
    }
    return entry;
  }
}
