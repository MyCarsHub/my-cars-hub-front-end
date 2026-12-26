import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { map, of } from 'rxjs';
import {
  DocumentLike,
  DocumentsCard,
  DocumentsCardOps,
  DocumentSlotDef,
} from '../../../components/documents/documents-card';
import { MAX_DOCUMENT_LABEL } from '../../../components/documents/document-file-rules';
import { FineAppealsService } from '../../../services/fine-appeals.service';
import { recordRights } from '../../../services/record-rights';
import type { FineAppeal, FineAppealDocument } from '../../../types/fine-appeal.types';

const KIND = 'APPEAL';

function toDocument(doc: FineAppealDocument): DocumentLike {
  return {
    id: doc.id,
    kind: KIND,
    kindLabel: 'Anexo',
    fileName: doc.fileName,
    sizeBytes: doc.sizeBytes,
    createdDate: doc.createdDate,
  };
}

/**
 * O anexo de um recurso (canvas MultRedRecorrer: um arquivo por recurso) — wrapper do `DocumentsCard` compartilhado, em linhas. A lista vem no
 * detalhe da multa (não há GET próprio); enviar, abrir e remover vão aos endpoints do recurso.
 * O card já confirma antes de remover e pede a URL assinada no instante de abrir (vida curta).
 */
@Component({
  selector: 'app-fine-appeal-documents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [DocumentsCard],
  template: `
    <app-documents-card
      variant="rows"
      title="Anexo"
      nounSingular="anexo"
      nounPlural="anexos"
      [slotDefs]="slotDefs"
      [ops]="ops"
      [attachable]="can.change()"
      [removable]="can.remove()"
      description="O recurso, o protocolo e a resposta do órgão."
    />
  `,
})
export class FineAppealDocuments {
  private readonly appeals = inject(FineAppealsService);
  protected readonly can = recordRights('FINES');

  readonly fineId = input.required<string>();
  readonly appeal = input.required<FineAppeal>();

  protected readonly slotDefs: DocumentSlotDef[] = [
    {
      kind: KIND,
      label: 'Anexo do recurso',
      hint: `PDF ou foto, até ${MAX_DOCUMENT_LABEL}`,
      required: false,
    },
  ];

  protected readonly ops: DocumentsCardOps = {
    list: () => of(this.appeal().documents.map(toDocument)),
    upload: (_kind, file) =>
      this.appeals.uploadDocument(this.fineId(), this.appeal().id, file).pipe(map(toDocument)),
    remove: (doc) => this.appeals.deleteDocument(this.fineId(), this.appeal().id, doc.id),
    signedUrl: (doc) => this.appeals.documentSignedUrl(this.fineId(), this.appeal().id, doc.id),
  };
}
