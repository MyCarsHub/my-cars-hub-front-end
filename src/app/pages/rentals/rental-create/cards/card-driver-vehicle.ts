import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SearchSelect, SearchSelectOption } from '../../../../components/search-select/search-select';
import { UiNext } from '../../../../services/ui-next.service';
import { CompleteLink, lostText } from '../../rental-readiness';

/** "Faltam dados do motorista: …" under a picker, with its "Completar" (prancha AlugFaltaCard). */
export interface PickerWarning {
  text: string;
  link: CompleteLink | null;
}

/**
 * Card 1 · Motorista e veículo (pranchas MvCombo D1–D4 / E1–E3). Duas listas com busca; quem
 * está com outro aluguel no período escolhido aparece apagado, com o motivo. O estado é da
 * página (`RentalCreate`): aqui só se mostra e se avisa.
 *
 * Trava no aluguel (08/12): o que falta no cadastro do escolhido aparece logo abaixo do campo,
 * no mesmo vermelho claro do "não está livre", com "Completar" (pranchas AlugFaltaCard/Desk).
 */
@Component({
  selector: 'app-rc-driver-vehicle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SearchSelect, RouterLink],
  host: { class: 'rc-cb rc-cols' },
  template: `
    @if (failed()) {
      <div class="rc-span" data-testid="pickers-failed">
        <p class="rc-err text-rose-700 dark:text-rose-300" role="alert">
          Não deu para carregar os motoristas e os carros.
        </p>
        <button type="button" class="rc-link" (click)="retry.emit()">Tentar de novo</button>
      </div>
    }
    <div class="rc-stack">
      <app-search-select
        label="Motorista"
        [required]="true"
        [placeholder]="next() && driversLoading() ? 'Carregando…' : 'Selecione o motorista'"
        searchPlaceholder="Buscar pelo nome"
        [foundWords]="['motorista encontrado', 'motoristas encontrados']"
        [emptyText]="next() && driversLoading() ? 'Carregando…' : 'Nenhum motorista encontrado.'"
        testId="driver"
        [options]="drivers()"
        [value]="driverId()"
        [error]="driverError()"
        (valueChange)="driverChange.emit($event)"
        (closed)="touched.emit('driverId')"
      />
      @if (driverLost()) {
        <p class="rc-err text-rose-700 dark:text-rose-300" role="alert">{{ driverLostText() }}</p>
      }
      @if (driverWarning(); as w) {
        <div class="rc-span" data-testid="driver-missing">
          <p class="rc-err text-rose-700 dark:text-rose-300" role="alert">{{ w.text }}</p>
          @if (w.link; as link) {
            <a class="rc-link" [routerLink]="link.commands" [queryParams]="link.queryParams"
              aria-label="Completar os dados do motorista" data-testid="driver-complete">Completar</a>
          }
        </div>
      }
    </div>
    <div class="rc-stack">
      <app-search-select
        label="Veículo"
        [required]="true"
        [placeholder]="next() && vehiclesLoading() ? 'Carregando…' : 'Selecione o veículo'"
        searchPlaceholder="Buscar pela placa ou modelo"
        [foundWords]="['veículo encontrado', 'veículos encontrados']"
        [emptyText]="next() && vehiclesLoading() ? 'Carregando…' : 'Nenhum veículo encontrado.'"
        testId="vehicle"
        [options]="vehicles()"
        [value]="vehicleId()"
        [error]="vehicleError()"
        (valueChange)="vehicleChange.emit($event)"
        (closed)="touched.emit('vehicleId')"
      />
      @if (vehicleLost()) {
        <p class="rc-err text-rose-700 dark:text-rose-300" role="alert">{{ vehicleLostText() }}</p>
      }
      @if (vehicleWarning(); as w) {
        <div class="rc-span" data-testid="vehicle-missing">
          <p class="rc-err text-rose-700 dark:text-rose-300" role="alert">{{ w.text }}</p>
          @if (w.link; as link) {
            <a class="rc-link" [routerLink]="link.commands" [queryParams]="link.queryParams"
              aria-label="Completar os dados do veículo" data-testid="vehicle-complete">Completar</a>
          }
        </div>
      }
    </div>
  `,
})
export class CardDriverVehicle {
  readonly drivers = input<readonly SearchSelectOption[]>([]);
  readonly vehicles = input<readonly SearchSelectOption[]>([]);
  readonly driverId = input('');
  readonly vehicleId = input('');
  readonly driverError = input<string | null>(null);
  readonly vehicleError = input<string | null>(null);
  readonly driverLost = input(false);
  readonly vehicleLost = input(false);
  /** Why the choice fell, when it is the record's status ("está suspenso"); `null` = not free on these dates. */
  readonly driverLostPhrase = input<string | null>(null);
  readonly vehicleLostPhrase = input<string | null>(null);
  readonly driverWarning = input<PickerWarning | null>(null);
  readonly vehicleWarning = input<PickerWarning | null>(null);
  readonly failed = input(false);
  /** A lista ainda não chegou: não é "nenhum encontrado". Só o visual novo diz. */
  readonly driversLoading = input(false);
  readonly vehiclesLoading = input(false);
  protected readonly next = inject(UiNext).on;

  protected readonly driverLostText = computed(() => lostText('DRIVER', this.driverLostPhrase()));
  protected readonly vehicleLostText = computed(() => lostText('VEHICLE', this.vehicleLostPhrase()));

  readonly driverChange = output<string>();
  readonly vehicleChange = output<string>();
  readonly touched = output<string>();
  readonly retry = output<void>();
}
