import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { VehiclesService } from '../../../services/vehicles.service';
import { VehicleListItem } from '../../../types/vehicle.types';

/**
 * FEAT-0625 — folha "Carros sem RENAVAM" (canvas Fase 2, pranchas 10 e 15): os carros que a
 * busca pula, cada um levando à edição do cadastro. Os ids vêm do backend (FEAT-0624); placa e
 * modelo, da lista de veículos.
 */
@Component({
  selector: 'app-fine-lookup-renavam-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ListRow, ListChevron, RouterLink],
  styles: `
    [appListRow] .t small { font-size: 14px; }
  `,
  template: `
    <app-bottom-sheet
      title="Carros sem RENAVAM"
      subtitle="A busca de multas pula esses carros. O RENAVAM está no documento do carro (CRLV)."
      (closed)="closed.emit()"
    >
      <div class="-mx-5 lg:-mx-6" data-renavam-list>
        @for (v of cars(); track v.id) {
          <a appListRow [routerLink]="['/veiculos', v.id, 'editar']" [attr.data-renavam-car]="v.id">
            <span
              class="flex flex-col w-14 flex-none rounded overflow-hidden bg-white text-neutral-900 ring-[1.5px] ring-inset ring-neutral-800"
              aria-hidden="true"
            >
              <i class="block h-[7px] bg-blue-900"></i>
              <span class="text-center text-xs font-bold tracking-wide pt-0.5 pb-1">{{ v.plate }}</span>
            </span>
            <span class="t">
              <b>{{ v.model }} · {{ v.yearModel }}</b>
              <small><span class="sr-only">Placa {{ v.plate }}. </span>Completar o cadastro</small>
            </span>
            <app-list-chevron />
          </a>
        } @empty {
          @if (loaded()) {
            <p class="px-5 lg:px-6 py-2 text-sm text-fg-muted">Não foi possível listar os carros agora.</p>
          }
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupRenavamSheet {
  private readonly vehicles = inject(VehiclesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleIds = input.required<readonly string[]>();
  readonly closed = output<void>();

  private readonly all = signal<VehicleListItem[]>([]);
  protected readonly loaded = signal(false);

  protected readonly cars = computed(() => {
    const ids = new Set(this.vehicleIds());
    return this.all().filter((v) => ids.has(v.id));
  });

  constructor() {
    this.vehicles
      .list({ size: 500, sort: 'plate_asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.all.set(page.content);
          this.loaded.set(true);
        },
        error: () => this.loaded.set(true),
      });
  }
}
