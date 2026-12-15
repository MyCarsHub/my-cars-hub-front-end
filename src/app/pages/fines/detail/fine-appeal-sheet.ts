import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { FinesService } from '../../../services/fines.service';
import { NotificationService } from '../../../services/notification.service';
import { Fine, UpdateFineRequest } from '../../../types/fine.types';
import { FineSubject } from './fine-subject';

/**
 * A multa como está, com a situação "Recorrida". `paidBy` e o aluguel ficam de fora: omitidos,
 * o servidor mantém o que está gravado (V123, FEAT-0592).
 */
export function appealPayload(fine: Fine): UpdateFineRequest {
  return {
    driverId: fine.driverId,
    infractionCode: fine.infractionCode,
    description: fine.description,
    infractionDate: fine.infractionDate,
    location: fine.location,
    amountCents: fine.amountCents,
    points: fine.points,
    severity: fine.severity,
    dueDate: fine.dueDate,
    status: 'CONTESTED',
    paidDate: fine.paidDate,
    notes: fine.notes,
  };
}

/**
 * "Registrar recurso" (canvas MultRedRecorrer): folha no celular, janela no computador. Grava a
 * multa como Recorrida, a mesma situação que Editar já grava. Data, órgão, protocolo e o arquivo
 * do recurso ainda não têm onde morar no servidor: a folha não os pede para não fingir que guarda.
 */
@Component({
  selector: 'app-fine-appeal-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, FineSubject],
  template: `
    <app-bottom-sheet
      title="Registrar recurso"
      subtitle="A multa fica Recorrida até o órgão responder. Deferido: ela vira Cancelada. Indeferido: volta para Em aberto."
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <app-fine-subject
        [plate]="plate()"
        [description]="fine().description"
        [amountCents]="fine().amountCents"
        [infractionDate]="fine().infractionDate"
        [driverName]="driverName()"
        [hadCar]="!!fine().rental"
      />

      @if (error(); as message) {
        <app-alert-banner class="mt-4 block" variant="error" [message]="message" />
      }

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2">
        <button type="button" data-action="cancel" [disabled]="saving()" (click)="close()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-[15px] font-semibold text-fg-soft bg-surface
                 border border-edge hover:bg-surface-muted disabled:opacity-50
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          Cancelar
        </button>
        <button type="button" data-action="confirm-appeal" [disabled]="saving()" (click)="confirm()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-[15px] font-semibold bg-primary-500 text-white
                 hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
          {{ saving() ? 'Registrando…' : 'Registrar recurso' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FineAppealSheet {
  private readonly finesService = inject(FinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly fine = input.required<Fine>();
  readonly plate = input<string | null>(null);
  readonly driverName = input<string | null>(null);

  readonly appealed = output<Fine>();
  readonly closed = output<void>();

  private readonly sheet = viewChild(BottomSheet);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected close(): void {
    if (this.saving()) return;
    this.sheet()?.requestClose();
  }

  protected confirm(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const f = this.fine();
    this.finesService.update(f.id, appealPayload(f)).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.notifications.success('Recurso registrado.');
        this.appealed.emit(updated);
        this.sheet()?.requestClose(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível registrar o recurso.'));
      },
    });
  }
}
