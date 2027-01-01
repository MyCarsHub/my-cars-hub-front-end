import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Button } from '../../../../components/core/button/button';
import { Icon } from '../../../../components/core/icon/icon';
import { monthTitle } from '../../../../components/calendar-field/calendar-math';
import { formatBrl } from '../../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import type { RefreshFipeRequest, VehicleFipe } from '../../../../types/vehicle.types';
import { fullDate } from '../../../../utils/fine-display';

/**
 * Valor FIPE do veículo no formulário de edição (FEAT-0697), SOMENTE LEITURA.
 *
 * O preço vem do servidor em centavos e aqui só é formatado; ninguém digita valor FIPE
 * (FEAT-0085: preço de mercado digitado entraria na depreciação com cara de FIPE).
 * "Atualizar FIPE" pede ao servidor a consulta (`POST /v1/vehicles/{id}/fipe`): com
 * retrato gravado o corpo vai vazio e o servidor reusa as coordenadas; sem retrato, só com
 * marca, modelo e ano escolhidos no catálogo (`coordinates`). Sem nenhum dos dois o botão
 * fica desabilitado com a nota do porquê, em vez de devolver um 400 a quem clicou.
 */
@Component({
  selector: 'app-vehicle-fipe-value',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon],
  host: { class: 'block' },
  template: `
    <div
      class="flex items-center gap-3 rounded-inner border border-edge-field p-2 pr-3"
      role="group"
      aria-label="Valor FIPE"
      data-fipe-value
    >
      <span
        class="grid h-13 w-11 flex-none place-items-center rounded-xl bg-fg/[0.07] text-fg"
        aria-hidden="true"
      >
        <app-icon name="tag" [size]="20" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="text-base text-fg tabular-nums" data-fipe-price>{{ line() }}</p>
        @if (fipe()) {
          <p class="text-sm text-pretty text-fg-muted" data-fipe-meta>{{ invite() }}</p>
          <p class="text-sm text-fg-subtle" data-fipe-checked>{{ checked() }}</p>
        } @else if (!canRefresh() && !readOnly()) {
          <p class="text-sm text-pretty text-fg-muted" data-fipe-hint>
            Para a primeira consulta, escolha marca, modelo e ano na tabela FIPE.
          </p>
        }
        <p class="text-sm text-danger-note" role="alert" data-fipe-error>{{ error() ?? '' }}</p>
      </div>
      @if (!readOnly()) {
        <button
          type="button"
          appButton="contrast"
          small
          class="size-11 flex-none px-0!"
          aria-label="Atualizar FIPE"
          data-fipe-refresh
          [phase]="refreshing() ? 'busy' : 'idle'"
          [disabled]="!canRefresh()"
          (click)="refresh()"
        >
          <app-icon name="refresh" [size]="20" />
        </button>
      }
    </div>
  `,
})
export class VehicleFipeValue {
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  /** Veículo já gravado; o componente só existe na edição. */
  readonly vehicleId = input.required<string>();
  /** Retrato gravado; `null` = nunca consultado. */
  readonly fipe = input<VehicleFipe | null>(null);
  /** Marca, modelo e ano escolhidos no catálogo nesta tela; `null` = nenhum. */
  readonly coordinates = input<RefreshFipeRequest | null>(null);
  /** Veículo vendido: mostra o valor, sem ação. */
  readonly readOnly = input(false);

  /** O retrato novo, para o formulário guardar. */
  readonly refreshed = output<VehicleFipe | null>();

  /** "FIPE, R$ 60.500,00". */
  protected readonly line = computed(() => {
    const snapshot = this.fipe();
    if (!snapshot) return 'FIPE ainda não consultada';
    return snapshot.price === null
      ? 'A tabela FIPE não tem este veículo.'
      : `FIPE, ${formatBrl(snapshot.price)}`;
  });

  protected readonly refreshing = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Retrato gravado ⇒ o servidor tem as coordenadas (a consulta só grava com as três). */
  protected readonly canRefresh = computed(
    () => this.fipe() !== null || this.coordinates() !== null,
  );

  /** "Dezembro de 2026. Toque para atualizar". O mês chega "2026-12" ou por extenso. */
  protected readonly invite = computed(() => {
    const given = this.fipe()?.referenceMonth ?? '';
    const month = /^\d{4}-\d{2}$/.test(given) ? monthTitle(given).replace(' ', ' de ') : given;
    const title = month.charAt(0).toUpperCase() + month.slice(1);
    return [title, this.readOnly() ? '' : 'Toque para atualizar'].filter(Boolean).join('. ');
  });
  protected readonly checked = computed(
    () => `Consultado em ${fullDate(this.fipe()?.checkedAt)}`,
  );

  protected refresh(): void {
    if (!this.canRefresh() || this.refreshing()) return;
    this.refreshing.set(true);
    this.error.set(null);
    this.vehicles
      .refreshFipe(this.vehicleId(), this.coordinates())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (vehicle) => {
          this.refreshing.set(false);
          this.refreshed.emit(vehicle.fipe ?? null);
        },
        error: (err: HttpErrorResponse) => {
          this.refreshing.set(false);
          this.error.set(
            this.apiErrors.messageFor(err, 'Não foi possível consultar a FIPE agora.'),
          );
        },
      });
  }
}
