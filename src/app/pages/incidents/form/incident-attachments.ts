import { computed, signal } from '@angular/core';
import { type Observable, of } from 'rxjs';

import { formatDocumentSize } from '../../../components/documents/document-file-rules';
import { injectSendInTurn } from '../../../components/documents/send-in-turn';
import type { PendingSlotView } from '../../../components/documents/pending-documents-block';
import type { SameSession } from '../../../services/still-here';
import type { IncidentDocumentKind } from '../../../types/vehicle-incident.types';

interface Waiting {
  readonly uid: string;
  readonly kind: IncidentDocumentKind;
  readonly file: File;
}

const SLOTS: readonly (readonly [kind: IncidentDocumentKind, label: string, note: string])[] = [
  ['DAMAGE_PHOTO', 'Foto do dano', 'Pode vir depois'],
  ['POLICE_REPORT', 'B.O.', 'Pode vir depois'],
  ['REPAIR_QUOTE', 'Orçamento', 'Da oficina'],
  ['OTHER', 'Outro', 'Opcional'],
];

/**
 * Os arquivos escolhidos no registro, antes de o sinistro existir: um por tipo, e sobem um a um
 * depois que ele é salvo. O que sobe sai da fila, então tentar de novo manda só o que faltou.
 * Criar num contexto de injeção.
 */
export class IncidentAttachments {
  private readonly sendInTurn = injectSendInTurn();
  readonly waiting = signal<readonly Waiting[]>([]);
  private seq = 0;

  readonly slots = computed<PendingSlotView[]>(() =>
    SLOTS.map(([kind, label, optionalNote]) => ({
      kind,
      label,
      hint: '',
      optionalNote,
      sent: false,
      files: this.waiting()
        .filter((one) => one.kind === kind)
        .map((one) => ({ id: one.uid, name: one.file.name, sizeText: formatDocumentSize(one.file.size), sent: false, blob: one.file })),
    })),
  );

  /** O segundo arquivo do mesmo tipo troca o primeiro. */
  pick(kind: string, file: File): void {
    this.seq += 1;
    const chosen: Waiting = { uid: `pend-${this.seq}`, kind: kind as IncidentDocumentKind, file };
    this.waiting.update((all) => [...all.filter((one) => one.kind !== kind), chosen]);
  }

  remove(uid: number | string): void {
    this.waiting.update((all) => all.filter((one) => one.uid !== uid));
  }

  send(upload: (kind: IncidentDocumentKind, file: File) => Observable<unknown>, same: SameSession): Observable<unknown> {
    if (this.waiting().length === 0) return of(undefined);
    return this.sendInTurn(this.waiting(), (one) => upload(one.kind, one.file), (one) => this.remove(one.uid), same);
  }
}
