import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiErrorService } from '../../../services/api-error.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';

/** The query param a list reads to show only one vehicle's records. */
export const VEHICLE_QUERY_PARAM = 'vehicleId';

/** The label while the vehicle is loading, or when the user cannot read it (driver: 403). */
export const VEHICLE_FILTER_FALLBACK_LABEL = 'Veículo selecionado';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The `?vehicleId=` filter of a list page (`/vistorias`, `/sinistros`).
 *
 * Reads the param once on creation, names the vehicle ("ABC-1D23 · Fiat Uno") for the chip,
 * and writes every change back to the URL with `replaceUrl`, so Back leaves the list instead
 * of stepping through each filter. A value that is not a UUID is dropped from the URL: the API
 * would answer 400 and the list would show an error for a typo in a link.
 *
 * Provide it in the page's `providers`: it reads that page's route.
 */
@Injectable()
export class VehicleQueryFilter {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  /** The driver's pages show no chip and `GET /vehicles/{id}` is 403 for him: the filter stays off. */
  private readonly isDriver = inject(SessionService).getCompanyRoleFromToken() === 'DRIVER';

  private readonly current = signal('');
  private readonly vehicleName = signal<string | null>(null);

  /** The vehicle id the list is narrowed to; empty when there is no vehicle filter. */
  readonly id = this.current.asReadonly();

  /** The chip text; empty when there is no vehicle filter. */
  readonly label = computed(() =>
    this.current() ? (this.vehicleName() ?? VEHICLE_FILTER_FALLBACK_LABEL) : '',
  );

  constructor() {
    if (this.isDriver) return;
    const raw = this.route.snapshot.queryParamMap.get(VEHICLE_QUERY_PARAM) ?? '';
    if (UUID_RE.test(raw)) {
      this.current.set(raw);
      this.loadName(raw);
    } else if (raw) {
      this.syncUrl('');
    }
  }

  /** Narrows the list to `id` (empty clears it) and keeps the URL in step. */
  set(id: string): void {
    if (this.isDriver) return;
    const next = UUID_RE.test(id) ? id : '';
    if (next === this.current()) return;
    this.current.set(next);
    this.vehicleName.set(null);
    if (next) this.loadName(next);
    this.syncUrl(next);
  }

  clear(): void {
    this.set('');
  }

  private loadName(id: string): void {
    this.vehicles
      .getOne(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (v) => {
          if (this.current() !== id) return;
          const model = formatVehicleLabel(v.brand, v.model);
          this.vehicleName.set([formatPlate(v.plate), model].filter(Boolean).join(' · '));
        },
        // The chip keeps the fallback label; the list itself still filters.
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  private syncUrl(id: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [VEHICLE_QUERY_PARAM]: id || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
