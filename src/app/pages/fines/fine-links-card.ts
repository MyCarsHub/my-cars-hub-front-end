import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ListChevron,
  ListGroup,
  ListRow,
} from '../../components/core/list-group/list-group';
import { VehicleSummary } from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { Fine } from '../../types/fine.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { adjustmentStatusMeta } from '../../utils/adjustments-view';
import { todayInBusinessTz } from '../../utils/business-clock';
import { brlFromCents, rentalPeriodLabel, shortDate } from '../../utils/fine-display';
import { driverChargeRow } from './responsibility/fine-responsibility';

/**
 * FEAT-0596 — card "Ligada a" (prancha 8): a multa abre o carro, o aluguel que tinha o
 * carro na data e o motorista. FEAT-0658 — "Cobrar do motorista" segue a decisão de quem
 * assume (telas 26 e 29): travada com o motivo, aberta quando o motorista assume sem
 * cobrança, e a cobrança gerada (status do Asaas e o Pix) quando ela existe.
 */
@Component({
  selector: 'app-fine-links-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ListGroup, ListRow, ListChevron, PersonNamePipe, StatusChip],
  host: { class: 'block' },
  template: `
    <app-list-group heading="Ligada a">
      <a appListRow data-link="vehicle" [routerLink]="['/veiculos', fine().vehicleId]">
        <span class="tile" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 17h14M6 17v2M18 17v2M4 13l2-6h12l2 6v4H4z" /><circle cx="8" cy="14" r="0.5" /><circle cx="16" cy="14" r="0.5" />
          </svg>
        </span>
        <span class="t">
          <b class="tabular-nums">Veículo {{ plate() }}</b>
          <small>{{ vehicleModel() || 'Abrir o veículo' }}</small>
        </span>
        <app-list-chevron />
      </a>

      @if (fine().rental; as rental) {
        <a appListRow data-link="rental" [routerLink]="['/alugueis', rental.id]">
          <span class="tile" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" />
            </svg>
          </span>
          <span class="t">
            <b>Aluguel de {{ rentalPeriod() }}</b>
            <small>Com o carro na data</small>
          </span>
          <app-list-chevron />
        </a>
      } @else {
        <div appListRow data-link="rental-none">
          <span class="tile" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" />
            </svg>
          </span>
          <span class="t">
            <b>Sem aluguel ligado</b>
            <small>Nenhum aluguel escolhido para a data. Dá para escolher em Editar.</small>
          </span>
        </div>
      }

      @if (fine().driverId; as driverId) {
        <a appListRow data-link="driver" [routerLink]="['/motoristas', driverId]">
          <span class="tile" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </span>
          <span class="t">
            <b>Motorista: {{ (driverName() | personName) || '—' }}</b>
            <small>{{ driverOrigin() }}</small>
          </span>
          <app-list-chevron />
        </a>
      } @else {
        <div appListRow data-link="driver-none">
          <span class="tile" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </span>
          <span class="t">
            <b>Motorista não informado</b>
            <small>Dá para escolher em Editar.</small>
          </span>
        </div>
      }

      @switch (chargeRow().kind) {
        @case ('offer') {
          <button type="button" appListRow data-link="charge-driver" aria-haspopup="dialog" (click)="chargeDriver.emit()">
            <span class="tile" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" />
              </svg>
            </span>
            <span class="t">
              <b>Cobrar do motorista</b>
              <small>O motorista assume. Nenhuma cobrança gerada ainda.</small>
            </span>
            <app-list-chevron />
          </button>
        }
        @case ('charged') {
          @if (charge(); as c) {
            <a appListRow data-link="driver-charge" [routerLink]="['/ajustes', c.id]">
              <span class="tile" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" />
                </svg>
              </span>
              <span class="t">
                <b>Cobrança ao motorista</b>
                <small class="tabular-nums">{{ chargeLine() }}</small>
              </span>
              <app-status-chip size="sm" [tone]="chargeStatus().tone" data-charge-status>{{ chargeStatus().label }}</app-status-chip>
              <app-list-chevron />
            </a>
            @if (pixUrl(); as pix) {
              <a appListRow data-link="driver-charge-pix" [href]="pix" target="_blank" rel="noopener noreferrer">
                <span class="tile" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
                  </svg>
                </span>
                <span class="t">
                  <b>Pix da cobrança</b>
                  <small>Abre o link de pagamento do Asaas<span class="sr-only"> (nova aba)</span></small>
                </span>
                <app-list-chevron />
              </a>
            }
          }
        }
        @case ('ended') {
          @if (charge(); as c) {
            <a appListRow data-link="driver-charge" [routerLink]="['/ajustes', c.id]">
              <span class="tile" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" />
                </svg>
              </span>
              <span class="t">
                <b>Cobrança ao motorista</b>
                <small class="tabular-nums">{{ chargeLine() }}</small>
              </span>
              <app-status-chip size="sm" [tone]="chargeStatus().tone" data-charge-status>{{ chargeStatus().label }}</app-status-chip>
              <app-list-chevron />
            </a>
          }
          <button type="button" appListRow data-link="charge-driver" aria-haspopup="dialog" (click)="chargeDriver.emit()">
            <span class="tile" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" />
              </svg>
            </span>
            <span class="t">
              <b>Cobrar do motorista</b>
              <small>A cobrança anterior foi encerrada. Dá para gerar outra.</small>
            </span>
            <app-list-chevron />
          </button>
        }
        @default {
          <div appListRow locked data-link="charge-driver">
            <span class="tile" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" />
              </svg>
            </span>
            <span class="t">
              <b>Cobrar do motorista</b>
              <small>{{ lockedText() }}</small>
            </span>
          </div>
        }
      }
    </app-list-group>
  `,
})
export class FineLinksCard {
  readonly fine = input.required<Fine>();
  readonly vehicle = input<VehicleSummary | null>(null);
  readonly driverName = input<string | null>(null);
  /** "Cobrar do motorista" quando o motorista assume e não há cobrança ainda. */
  readonly chargeDriver = output<void>();

  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate));
  protected readonly vehicleModel = computed(() => {
    const v = this.vehicle();
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  });
  protected readonly rentalPeriod = computed(() => {
    const r = this.fine().rental;
    return r ? rentalPeriodLabel(r) : '';
  });
  /** O motorista veio do aluguel da data, ou foi escolhido à mão no cadastro. */
  protected readonly driverOrigin = computed(() => {
    const f = this.fine();
    return f.rental && f.rental.driverId === f.driverId
      ? 'Achado pelo aluguel na data'
      : 'Informado no cadastro da multa';
  });

  protected readonly chargeRow = computed(() => driverChargeRow(this.fine()));
  protected readonly lockedText = computed(() => {
    const row = this.chargeRow();
    return row.kind === 'locked' ? row.text : '';
  });
  protected readonly charge = computed(() => {
    const row = this.chargeRow();
    return row.kind === 'charged' || row.kind === 'ended' ? row.charge : null;
  });
  /** "R$ 130,16 · vence 21/12 · Pix". */
  protected readonly chargeLine = computed(() => {
    const c = this.charge();
    return c ? `${brlFromCents(c.amountCents)} · vence ${shortDate(c.dueDate)} · Pix` : '';
  });
  protected readonly chargeStatus = computed(() => {
    const c = this.charge();
    return adjustmentStatusMeta(c?.status ?? '', c?.dueDate ?? '', todayInBusinessTz());
  });
  /** Só a cobrança viva tem Pix para pagar. */
  protected readonly pixUrl = computed(() =>
    this.chargeRow().kind === 'charged' ? (this.charge()?.pixUrl ?? null) : null,
  );
}
