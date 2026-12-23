import { DestroyRef, Injector, Signal, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpContext } from '@angular/common/http';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { DashboardSummaryDto } from '../../types/dashboard.types';

/**
 * The vehicles list signs the photo of this many cars per request and cannot be asked for given
 * cars. In a larger fleet the answer could miss the very cars of the ranking, so it is not asked:
 * those keep the drawn car until `byVehicle` itself brings the photo.
 */
export const PHOTOS_PER_REQUEST = 24;

/**
 * New look: pictures of the "Top 5 veículos", by vehicle id. ONE request per visit, only after the
 * page has its numbers and only for whoever opens the fleet. It is a decoration: if it fails, the
 * drawn car stays and no error notice opens. Must be called from an injection context.
 */
export function injectCarPhotos(
  summary: Signal<DashboardSummaryDto | null>,
  isOperator: Signal<boolean>,
): Signal<ReadonlyMap<string, VehicleThumbSource>> {
  const next = inject(UiNext).on;
  const injector = inject(Injector);
  const photos = signal<ReadonlyMap<string, VehicleThumbSource>>(new Map());
  let asked = false;
  const life = inject(DestroyRef);
  effect(() => {
    const s = summary();
    if (asked || !s || !next() || !isOperator()) return;
    if (!s.finance?.byVehicle?.length || s.fleet.vehiclesTotal > PHOTOS_PER_REQUEST) return;
    asked = true;
    untracked(() => {
      injector
        .get(VehiclesService)
        .list(
          { size: PHOTOS_PER_REQUEST, sort: 'plate_asc', includePhoto: true },
          { apart: true, context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
        )
        .pipe(takeUntilDestroyed(life))
        .subscribe({
          next: (page) => photos.set(new Map((page.content ?? []).map((v) => [v.id, v]))),
          error: () => undefined,
        });
    });
  });
  return photos;
}
