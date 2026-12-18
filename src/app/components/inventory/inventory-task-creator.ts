import { Injectable, inject } from '@angular/core';

import { ApiErrorService } from '../../services/api-error.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { InventorySource, VehicleInventoryItem } from '../../types/inventory.types';
import { InventoryDraft } from '../../utils/inventory-view';
import { restockTask } from './inventory-task';

/**
 * Cria em Anotações a tarefa de repor o que a conferência deixou faltando ou avariado,
 * vinculada ao carro. Só depois que o inventário gravou: se a tarefa falhar, o inventário já
 * está salvo e o aviso diz isso.
 */
@Injectable({ providedIn: 'root' })
export class InventoryTaskCreator {
  private readonly notes = inject(NotesService);
  private readonly notify = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);

  create(
    items: readonly VehicleInventoryItem[],
    draft: InventoryDraft,
    vehicleId: string,
    source: InventorySource,
    /** O aviso do inventário salvo: vai junto com o da tarefa, num toast só. */
    saved: string,
  ): void {
    const body = restockTask(items, draft, vehicleId, source);
    if (!body) {
      this.notify.success(saved);
      return;
    }
    this.notes.create(body).subscribe({
      next: () => this.notify.success(`${saved} Tarefa criada em Anotações.`),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.notify.error('O inventário foi salvo, mas a tarefa não foi criada em Anotações.');
      },
    });
  }
}
