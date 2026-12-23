import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip, StatusChipTone } from '../../components/core/status-chip/status-chip';
import { CarSinceSheet } from '../../components/owner-payouts/car-since-sheet';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { formatBRL } from '../../types/dashboard.types';
import { CarSince } from '../../types/owner-payout-edit.types';
import { OwnerVehicle } from '../../types/owner.types';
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
 * ficou de fora. A linha abre o carro; "Mudar a data" fica nos 3 pontos.
 */
@Component({
  selector: 'app-owner-cars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ActionsMenu, ListGroup, ListRow, StatusChip, CarSinceSheet],
  host: { class: 'block' },
  template: `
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
            <button type="button" role="menuitem" data-car-change-since (click)="changing.set(v.id)" [class]="menuItem">Mudar a data</button>
            <a role="menuitem" [routerLink]="['/veiculos', v.id]" [class]="menuItem">Ver o carro</a>
          </app-actions-menu>
        </div>
      } @empty {
        <div appListRow><span class="t"><small>Nenhum carro ligado a este proprietário. Escolha-o no cadastro do veículo.</small></span></div>
      }
    </app-list-group>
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
export class OwnerCars implements OnInit {
  private readonly service = inject(OwnerPayoutEditService);
  private readonly apiErrors = inject(ApiErrorService);

  readonly ownerId = input.required<string>();
  readonly ownerName = input.required<string>();
  readonly vehicles = input.required<readonly OwnerVehicle[]>();
  /** O proprietário tem CPF e CNPJ: cada carro diz qual dos dois usa (FIX-0984). */
  readonly showDocument = input(false);
  /** Uma data mudou: os totais do proprietário precisam vir de novo. */
  readonly changed = output<void>();

  protected readonly menuItem = MENU_ITEM;
  protected readonly changing = signal<string | null>(null);
  protected readonly failed = signal(false);
  private readonly since = signal<ReadonlyMap<string, CarSince>>(new Map());

  protected readonly rows = computed(() =>
    this.vehicles().map((v) => {
      const s = this.since().get(v.id);
      return {
        id: v.id,
        plate: v.plate,
        line: [[v.brand, v.model].filter(Boolean).join(' '), v.yearModel].filter(Boolean).join(' · '),
        document: this.showDocument() ? (v.ownerDocumentType ?? null) : null,
        tone: VEHICLE_TONE[v.status ?? ''] ?? ('neutral' as const),
        status: vehicleStatusMeta(v.status).label,
        since: s ? sinceLabel(s.since) : null,
        leftOut: s && s.leftOutCents > 0 ? `${formatBRL(s.leftOutCents)} de fora` : null,
      };
    }),
  );

  ngOnInit(): void {
    this.load();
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
