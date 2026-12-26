import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { Icon } from '../../components/core/icon/icon';
import { PageCard } from '../../components/core/page-card/page-card';
import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip, StatusChipTone } from '../../components/core/status-chip/status-chip';
import { VehicleThumb } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { CarSinceSheet } from '../../components/owner-payouts/car-since-sheet';
import { PlatePipe } from '../../pipes/plate.pipe';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import { VehiclePictures } from '../../services/vehicle-pictures';
import { formatBRL } from '../../types/dashboard.types';
import { CarSince } from '../../types/owner-payout-edit.types';
import { OwnerVehicle } from '../../types/owner.types';
import { rentedChip } from '../../utils/owner-payout-now';
import { fullDate } from '../../utils/owners-view';
import { sinceLabel } from '../../utils/payout-edit-view';
import { vehicleStatusMeta } from '../../utils/status-maps';

const VEHICLE_TONE: Record<string, StatusChipTone> = {
  AVAILABLE: 'green',
  RENTED: 'blue',
  MAINTENANCE: 'amber',
};
const MENU_ITEM = 'w-full flex items-center gap-2 px-3 py-3 text-sm text-fg-soft hover:bg-surface-muted min-h-[44px] text-left';

/**
 * Os carros do proprietário, cada um com o dia desde quando o aluguel conta para ele e quanto
 * ficou de fora. A linha abre o carro; "Mudar a data" fica nos 3 pontos. No visual novo cada carro é
 * uma foto grande com o que rendeu no período do cartão laranja.
 */
@Component({
  selector: 'app-owner-cars',
  providers: [VehiclePictures],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsMenu, Icon, ListGroup, ListRow, PageCard, PlatePipe, StatusChip, CarSinceSheet, VehicleThumb],
  host: { class: 'block' },
  template: `
    @if (next()) {
      <app-page-card title="Carros">
        <app-status-chip cardActions size="sm" [tone]="rented().tone" data-cars-rented>{{ rented().label }}</app-status-chip>
        <div class="p-4 sm:p-6">
          <ul class="grid grid-cols-2 gap-x-3 gap-y-5 lg:grid-cols-2" [class.sm:grid-cols-3]="rows().length > 2">
            @for (v of rows(); track v.id) {
              <li class="relative min-w-0" data-owner-car>
                <app-vehicle-thumb class="h-auto! w-full! lg:h-auto! lg:w-full! aspect-4/3 rounded-2xl!" [vehicle]="v.look" />
                <div class="mt-2.5 flex items-start justify-between pl-1">
                  <div class="min-w-0">
                    <a
                      [routerLink]="['/veiculos', v.id]"
                      class="block text-base font-semibold text-fg after:absolute after:inset-0 after:rounded-2xl after:content-['']
                             focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-400"
                    >{{ v.plate | plate }}</a>
                    <span class="mt-0.5 block text-sm text-fg-muted">{{ v.name }}</span>
                  </div>
                  <app-actions-menu class="relative z-[1] -mt-2.5 -mr-1.5 shrink-0" [label]="'Ações do ' + v.plate" [menuWidth]="220" [pop]="true">
                    @if (can.change()) {
                      <button type="button" role="menuitem" data-car-change-since (click)="changing.set(v.id)" [class]="menuItem"><app-icon name="calendar" [size]="24" />Mudar a data</button>
                    }
                    <a role="menuitem" [routerLink]="['/veiculos', v.id]" [class]="menuItem"><app-icon name="car" [size]="24" />Ver o carro</a>
                  </app-actions-menu>
                </div>
                <div class="space-y-1 pl-1 text-sm text-fg-muted tabular-nums">
                  @if (v.amount) { <b class="mt-1 block text-lg font-medium text-fg" data-car-amount>{{ v.amount }}</b> }
                  @if (!v.isRented) { <span class="block">{{ v.status }}</span> }
                  @if (v.document) { <span class="block" data-vehicle-document>Documento do carro: {{ v.document }}</span> }
                  @if (v.sinceDay) { <span class="block" data-car-since>Conta desde <span class="block text-fg">{{ v.sinceDay }}</span></span> }
                  @if (v.leftOut) { <span class="block" data-car-left-out>{{ v.leftOut }}</span> }
                </div>
              </li>
            } @empty {
              <li class="col-span-full text-base text-fg-muted">{{ empty() }}</li>
            }
          </ul>
        </div>
      </app-page-card>
    } @else {
    <app-list-group [heading]="'Carros dele (' + vehicles().length + ')'" flushTop>
      @for (v of rows(); track v.id) {
        <div appListRow data-owner-car>
          <span class="t">
            <b class="tabular-nums">
              <a
                [routerLink]="['/veiculos', v.id]"
                class="rounded-md after:absolute after:inset-0 after:content-[''] focus:outline-none
                       focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary-400"
              >{{ v.plate }}</a>
            </b>
            <small>{{ v.line }}</small>
            @if (v.document) { <small data-vehicle-document>Documento do carro: {{ v.document }}</small> }
            @if (v.since) { <small class="tabular-nums" data-car-since>{{ v.since }}</small> }
            @if (v.leftOut) { <small class="tabular-nums" data-car-left-out>{{ v.leftOut }}</small> }
          </span>
          <app-status-chip [tone]="v.tone" size="sm">{{ v.status }}</app-status-chip>
          <app-actions-menu class="relative z-[1] -mr-2" [label]="'Ações do ' + v.plate" [menuWidth]="220" [pop]="true">
            @if (can.change()) {
              <button type="button" role="menuitem" data-car-change-since (click)="changing.set(v.id)" [class]="menuItem">Mudar a data</button>
            }
            <a role="menuitem" [routerLink]="['/veiculos', v.id]" [class]="menuItem">Ver o carro</a>
          </app-actions-menu>
        </div>
      } @empty {
        <div appListRow><span class="t"><small>{{ empty() }}</small></span></div>
      }
    </app-list-group>
    }
    @if (failed()) {
      <p class="mt-2 px-1.5 text-sm text-fg-muted" data-cars-since-error>
        Não deu para ler desde quando cada carro conta.
        <button type="button" (click)="load()" class="min-h-11 font-semibold underline">Tentar de novo</button>
      </p>
    }

    @if (changing(); as id) {
      <app-car-since-sheet
        [ownerId]="ownerId()"
        [ownerName]="ownerName()"
        [vehicleId]="id"
        (done)="onSaved()"
        (stale)="onSaved()"
        (closed)="changing.set(null)"
      />
    }
  `,
})
export class OwnerCars {
  protected readonly next = inject(UiNext).on;
  protected readonly can = recordRights('PAYOUTS');
  /** The owner of a car is chosen in the car, by who changes the owner and the car. */
  private readonly vehicleForm = recordRights('VEHICLES');
  protected readonly empty = computed(() =>
    this.can.change() && this.vehicleForm.change()
      ? 'Nenhum carro ligado a este proprietário. Escolha-o no cadastro do veículo.'
      : 'Nenhum carro ligado a este proprietário.',
  );
  private readonly service = inject(OwnerPayoutEditService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly pictures = inject(VehiclePictures);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly vehicles = input.required<readonly OwnerVehicle[]>();
  /** O proprietário tem CPF e CNPJ: cada carro diz qual dos dois usa (FIX-0984). */
  readonly showDocument = input(false);
  /** O que cada carro rendeu no período da tela, por id (visual novo). */
  readonly amounts = input<ReadonlyMap<string, number>>(new Map());
  /** Uma data mudou: os totais do proprietário precisam vir de novo. */
  readonly changed = output<void>();

  protected readonly menuItem = MENU_ITEM;
  protected readonly changing = signal<string | null>(null);
  protected readonly failed = signal(false);
  private readonly since = signal<ReadonlyMap<string, CarSince>>(new Map());

  protected readonly rented = computed(() => rentedChip(this.vehicles().map((v) => v.status)));

  protected readonly rows = computed(() =>
    this.vehicles().map((v) => {
      const s = this.since().get(v.id);
      const cents = this.amounts().get(v.id);
      return {
        id: v.id,
        plate: v.plate,
        line: [[v.brand, v.model].filter(Boolean).join(' '), v.yearModel].filter(Boolean).join(' · '),
        name: [v.model ?? v.brand, v.yearModel].filter(Boolean).join(', '),
        look: this.pictures.of(v.id, v.model),
        amount: cents === undefined ? null : formatBRL(cents),
        isRented: v.status === 'RENTED',
        document: this.showDocument() ? (v.ownerDocumentType ?? null) : null,
        tone: VEHICLE_TONE[v.status ?? ''] ?? ('neutral' as const),
        status: vehicleStatusMeta(v.status).label,
        since: s ? sinceLabel(s.since) : null,
        sinceDay: s ? (s.since ? fullDate(s.since) : 'o início') : null,
        leftOut: s && s.leftOutCents > 0 ? `${formatBRL(s.leftOutCents)} de fora` : null,
      };
    }),
  );

  constructor() {
    effect(() => {
      this.ownerId();
      untracked(() => this.load());
    });
    effect(() => {
      const ids = this.vehicles().map((v) => v.id);
      if (this.next()) untracked(() => this.pictures.load(ids));
    });
  }

  protected load(): void {
    if (this.vehicles().length === 0) return;
    this.failed.set(false);
    this.service.carsSince(this.ownerId()).subscribe({
      next: (cars) => this.since.set(new Map(cars.map((c) => [c.vehicleId, c]))),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.failed.set(true);
      },
    });
  }

  protected onSaved(): void {
    this.load();
    this.changed.emit();
  }
}
