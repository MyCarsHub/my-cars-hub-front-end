import { computed, inject, signal } from '@angular/core';

import { RowAction, type RowActionOptions } from '../../components/lists/row-action';
import { ApiErrorService } from '../../services/api-error.service';
import { ownedErrors } from '../../services/http-errors.context';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { MaintenanceListItem } from '../../types/maintenance.types';
import { isInputRejection } from './components/conclude-maintenance-dialog/conclude-maintenance-dialog';
import { MAINTENANCE_WRITES, maintenanceName } from './maintenance-words';

/**
 * As ações de uma linha de manutenção: excluir, cancelar e concluir (backend: `/cancel`,
 * `/conclude`). Criar num contexto de injeção.
 */
export class MaintenanceListActions {
  private readonly service = inject(MaintenancesService);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);

  /** `done(spent)`: relê a lista e os números; `spent` = o dinheiro gasto pode ter mudado. */
  constructor(private readonly done: (spent: boolean) => void) {}

  /** Falha de qualquer das três. Banner, logo acima da lista. */
  readonly error = signal<string | null>(null);

  readonly removal = new RowAction<MaintenanceListItem>({
    ...this.common('remove', 'Manutenção removida.'),
    request: (m) => this.service.remove(m.id, ownedErrors()),
    // Só o que a empresa paga entra no gasto.
    done: (m) => this.done((m.paidBy ?? 'COMPANY') === 'COMPANY'),
  });

  readonly cancelation = new RowAction<MaintenanceListItem>({
    ...this.common('cancel', 'Manutenção cancelada.'),
    request: (m) => this.service.cancel(m.id, ownedErrors()),
    done: (m) => this.done((m.paidBy ?? 'COMPANY') === 'COMPANY'),
  });

  readonly conclusion = new RowAction<MaintenanceListItem, number>({
    ...this.common('conclude', 'Manutenção concluída.'),
    request: (m, hodometerReading) => {
      this.refusal.set(null);
      return this.service.conclude(m.id, { hodometerReading }, ownedErrors());
    },
    // Concluir não muda valor nem data: o gasto é o mesmo.
    done: () => this.done(false),
    // 400/422 = leitura recusada pelo backend; corrigível no próprio campo. O resto (409 de
    // status, 404, 5xx) fecha e vai para o banner.
    keepOpen: (err, message) => {
      if (!isInputRejection(err)) return false;
      this.refusal.set(message);
      return true;
    },
  });

  /** Recusa da leitura, mostrada DENTRO do diálogo, que fica aberto com o valor digitado. */
  readonly refusal = signal<string | null>(null);
  private readonly reading = signal<number | null>(null);
  private readonly lookupFailed = signal(false);
  /**
   * Hodômetro do veículo da linha. `VehicleListItem` não traz a leitura, então ela é buscada ao
   * abrir o diálogo e chega depois da abertura.
   */
  readonly vehicleHodometer = this.reading.asReadonly();
  /** A busca falhou: o campo abre vazio e sem sugestão. */
  readonly vehicleFailed = this.lookupFailed.asReadonly();
  /** Leitura sugerida: a real do veículo quando disponível, senão a já gravada. */
  readonly suggested = computed(
    () => this.reading() ?? this.conclusion.record()?.hodometerReading ?? null,
  );

  /**
   * O diálogo abre imediatamente com a leitura gravada e adota a do veículo quando ela chega
   * (enquanto o campo não foi editado).
   */
  askConclude(m: MaintenanceListItem): void {
    this.reading.set(null);
    this.lookupFailed.set(false);
    this.refusal.set(null);
    this.conclusion.ask(m);
    this.vehicles.getOne(m.vehicleId).subscribe({
      next: (v) => {
        if (this.conclusion.record()?.id === m.id) this.reading.set(v.hodometer ?? null);
      },
      // Sem a leitura do veículo o campo fica vazio: troca a dica genérica por
      // uma que diz explicitamente ao usuário para digitar a leitura atual.
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        if (this.conclusion.record()?.id === m.id) this.lookupFailed.set(true);
      },
    });
  }

  private common(
    write: 'remove' | 'cancel' | 'conclude',
    success: string,
  ): Pick<RowActionOptions<MaintenanceListItem, unknown>, 'name' | 'words' | 'success' | 'error'> {
    return {
      name: (m) => maintenanceName(m.description),
      words: MAINTENANCE_WRITES[write],
      success,
      error: this.error,
    };
  }
}
