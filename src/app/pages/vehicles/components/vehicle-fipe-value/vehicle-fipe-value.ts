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
import { BrlPipe, formatBrl } from '../../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import { UiNext } from '../../../../services/ui-next.service';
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
  imports: [BrlPipe, Button, Icon],
  host: { class: 'block' },
  template: `
    @if (next()) {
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
    } @else {
      <section
        class="rounded-xl bg-surface-muted p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        aria-labelledby="veiculo-fipe-title"
        data-fipe-value
      >
        <div class="min-w-0">
          <h3 id="veiculo-fipe-title" class="text-sm font-medium text-fg-soft">Valor FIPE</h3>
          @if (fipe(); as snapshot) {
            @if (snapshot.price !== null) {
              <p class="text-lg font-semibold text-fg-body tabular-nums" data-fipe-price>
                {{ snapshot.price | brl }}
              </p>
            } @else {
              <p class="text-base text-fg-body" data-fipe-price>
                A tabela FIPE não tem este veículo.
              </p>
            }
            <p class="text-xs text-fg-subtle mt-1" data-fipe-meta>{{ meta() }}</p>
          } @else {
            <p class="text-base text-fg-body" data-fipe-price>Ainda não consultado.</p>
          }
          @if (!canRefresh() && !readOnly()) {
            <p class="text-xs text-fg-subtle mt-1" data-fipe-hint>
              Para a primeira consulta, escolha marca, modelo e ano na tabela FIPE.
            </p>
          }
          <p class="text-xs text-rose-600 dark:text-rose-300 mt-1" role="alert" data-fipe-error>
            {{ error() ?? '' }}
          </p>
        </div>
        @if (!readOnly()) {
          <button
            type="button"
            data-fipe-refresh
            (click)="refresh()"
            [disabled]="!canRefresh() || refreshing()"
            [attr.aria-busy]="refreshing()"
            class="inline-flex items-center justify-center min-h-12 px-4 rounded-xl text-base font-medium shrink-0
                   text-primary-700 dark:text-primary-400 bg-surface hover:bg-primary-50 dark:hover:bg-primary-500/10
                   disabled:opacity-60 disabled:cursor-not-allowed transition-colors
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            {{ refreshing() ? 'Consultando…' : 'Atualizar FIPE' }}
          </button>
        }
      </section>
    }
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

  protected readonly next = inject(UiNext).on;
  /** Visual novo: "FIPE, R$ 60.500,00". */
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

  protected readonly meta = computed(() => {
    const snapshot = this.fipe();
    if (!snapshot) return '';
    const month = snapshot.referenceMonth ? `Referência ${snapshot.referenceMonth} · ` : '';
    return `${month}consultado em ${fullDate(snapshot.checkedAt)}`;
  });

  /** Visual novo: "Dezembro de 2026. Toque para atualizar". O mês chega "2026-12" ou por extenso. */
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
