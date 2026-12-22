import { Injectable, computed, inject, signal } from '@angular/core';

import { ApiErrorService } from '../../../services/api-error.service';
import { OwnerPayoutEditService } from '../../../services/owner-payout-edit.service';
import { PayoutDetails } from '../../../types/owner-payout-edit.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { datesChangedLine, suggestionLabel } from '../../../utils/payout-edit-view';
import { periodRange } from '../../../utils/payout-periods';

type EditSheet = { kind: 'dates' } | { kind: 'paid' } | { kind: 'since'; vehicleId: string };

/**
 * A edição do repasse no extrato: o que ficou de fora, quem mudou o quê e a folha aberta. Provido
 * no componente do extrato. Se a leitura falha, o extrato continua inteiro e a tela diz o que faltou.
 */
@Injectable()
export class StatementEdit {
  private readonly service = inject(OwnerPayoutEditService);
  private readonly apiErrors = inject(ApiErrorService);

  readonly details = signal<PayoutDetails | null>(null);
  readonly failed = signal(false);
  readonly sheet = signal<EditSheet | null>(null);
  private asked: string | null = null;

  /** "Marina, Dono, mudou as datas hoje às 10h18. Antes: …", só com datas escolhidas. */
  readonly datesLine = computed(() => {
    const d = this.details();
    if (!d?.datesChosen) return null;
    const changed = datesChangedLine(d.changes, todayInBusinessTz());
    if (changed) return changed;
    return d.suggested
      ? `Datas escolhidas. ${suggestionLabel(d.suggested.frequency)}: ${periodRange(d.suggested)}.`
      : 'Datas escolhidas.';
  });

  /** `soft` guarda o que está na tela enquanto lê de novo (depois de salvar). */
  load(ownerId: string, key: string, soft: boolean): void {
    this.asked = key;
    this.failed.set(false);
    if (!soft) this.details.set(null);
    this.service.details(ownerId, key).subscribe({
      next: (d) => {
        if (key === this.asked) this.details.set(d);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        if (key !== this.asked) return;
        this.details.set(null);
        this.failed.set(true);
      },
    });
  }
}
