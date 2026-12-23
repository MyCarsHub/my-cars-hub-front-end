import { Injectable, inject, signal } from '@angular/core';

import type { VehicleThumbSource } from '../components/vehicles/vehicle-thumb/vehicle-thumb';
import { ApiErrorService } from './api-error.service';
import { VehiclesService } from './vehicles.service';

/** Cada foto é uma assinatura no storage: quem tem mais carros vê os outros no carro desenhado. */
const MAX_PHOTOS = 12;

/**
 * A foto dos carros de uma resposta que só traz a placa e o modelo (os do proprietário). Vai em
 * `providers` do componente. É enfeite: sem a foto, `app-vehicle-thumb` desenha o carro.
 */
@Injectable()
export class VehiclePictures {
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly asked = new Set<string>();
  private readonly found = signal<ReadonlyMap<string, VehicleThumbSource>>(new Map());

  load(ids: readonly string[]): void {
    for (const id of ids.slice(0, MAX_PHOTOS)) {
      if (this.asked.has(id)) continue;
      this.asked.add(id);
      this.vehicles.getOne(id, { includePhoto: true }).subscribe({
        next: ({ photoUrl, type, model, color }) =>
          this.found.update((all) => new Map(all).set(id, { photoUrl, type, model, color })),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
    }
  }

  of(id: string, model: string | null): VehicleThumbSource {
    return this.found().get(id) ?? { model };
  }
}
