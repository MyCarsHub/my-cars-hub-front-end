import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

import { ApiErrorService } from '../../services/api-error.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { InventorySource, VehicleInventoryItem } from '../../types/inventory.types';
import { InventoryDraft } from '../../utils/inventory-view';
import { restockTask } from './inventory-task';

/** Sem nada salvo no inventário (só a tarefa), o aviso é só o da tarefa. */
function taskToast(saved: string): string {
  return saved ? `${saved} Tarefa criada em Anotações.` : 'Tarefa criada em Anotações.';
}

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
    /** O aviso do inventário salvo, num toast só com o da tarefa; vazio quando nada mudou. */
    saved: string,
  ): void {
    const body = restockTask(items, draft, vehicleId, source);
    if (!body) {
      if (saved) this.notify.success(saved);
      return;
    }
    this.notes.create(body).subscribe({
      next: () => this.notify.success(taskToast(saved)),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.notify.error(
          saved
            ? 'O inventário foi salvo, mas a tarefa não foi criada em Anotações.'
            : 'Não foi possível criar a tarefa em Anotações.',
        );
      },
    });
  }

  /**
   * Título + corpo das tarefas abertas vinculadas ao carro, para não oferecer uma segunda
   * «Repor «Macaco»». Falhou a leitura: segue sem saber (lista vazia), a conferência não para.
   */
  openTitles(vehicleId: string): Observable<readonly string[]> {
    return this.notes
      .list({ status: 'OPEN', kind: 'TASK', linkType: 'VEHICLE', linkId: vehicleId, size: 100 })
      .pipe(
        map((page) => page.content.map((n) => `${n.title}\n${n.body ?? ''}`)),
        catchError(() => of([])),
      );
  }
}
