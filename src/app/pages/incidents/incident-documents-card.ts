import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { UiNext } from '../../services/ui-next.service';
import { MAX_DOCUMENT_LABEL } from '../../components/documents/document-file-rules';
import {
  DocumentsCard,
  DocumentsCardOps,
  DocumentSlotDef,
} from '../../components/documents/documents-card';
import { ownedErrors } from '../../services/http-errors.context';
import { recordRights } from '../../services/record-rights';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import {
  INCIDENT_DOCUMENT_KIND_META,
  IncidentDocumentKind,
} from '../../types/vehicle-incident.types';

/**
 * Anexos do sinistro — wrapper do `DocumentsCard` compartilhado (FIX-0234,
 * adoção em MODO N): `maxPerKind` ilimitado porque várias fotos do dano na
 * MESMA ocorrência é o caso NORMAL, não a exceção. O antigo `<select>` de tipo
 * morreu na adoção: cada tipo agora é um slot tocável, como nos irmãos.
 *
 * O sinistro chama seus arquivos de ANEXO, não "documento": `nounSingular`
 * mantém toasts, erros, diálogo e rótulos acessíveis coerentes com o título
 * "Anexos" (FIX-0234, iteração 3).
 *
 * Nenhum tipo é essencial (`required: false` em todos): sinistro sem boletim
 * existe, e cobrar um "N de M" aqui seria inventar obrigação — o card
 * compartilhado esconde o contador quando não há essencial.
 */
@Component({
  selector: 'app-incident-documents-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [DocumentsCard],
  template: `
    <app-documents-card
      [title]="next() ? 'Fotos e documentos' : 'Anexos'"
      nounSingular="anexo"
      nounPlural="anexos"
      [slotDefs]="slotDefs"
      [ops]="ops"
      [attachable]="can.change()"
      [removable]="can.remove()"
      [maxPerKind]="maxPerKind"
      [description]="next() ? 'PDF, JPG, PNG, WebP ou HEIC, até ' + maxLabel + ' cada.' : 'Fotos do dano, boletim de ocorrência, orçamento de reparo. Aceitos PDF, JPG, PNG, WebP e HEIC/HEIF, até ' + maxLabel + ' por arquivo.'"
    />
  `,
})
export class IncidentDocumentsCard {
  private readonly incidentsService = inject(VehicleIncidentsService);
  /** The incidents live in the area of the inspections. */
  protected readonly can = recordRights('INSPECTIONS');

  protected readonly next = inject(UiNext).on;
  protected readonly maxLabel = MAX_DOCUMENT_LABEL;

  readonly incidentId = input.required<string>();

  /** MODO N: nenhum teto por tipo — fotos do dano se acumulam por natureza. */
  protected readonly maxPerKind = Infinity;

  protected readonly slotDefs: DocumentSlotDef[] = [
    {
      kind: 'DAMAGE_PHOTO',
      label: INCIDENT_DOCUMENT_KIND_META['DAMAGE_PHOTO'],
      hint: this.next() ? '' : 'Fotos tiradas no local valem mais que qualquer descrição depois.',
      required: false,
    },
    {
      kind: 'POLICE_REPORT',
      label: INCIDENT_DOCUMENT_KIND_META['POLICE_REPORT'],
      hint: this.next() ? '' : 'O B.O. registrado da ocorrência.',
      required: false,
    },
    {
      kind: 'REPAIR_QUOTE',
      label: INCIDENT_DOCUMENT_KIND_META['REPAIR_QUOTE'],
      hint: this.next() ? 'Da oficina' : 'Orçamento da oficina para o reparo.',
      required: false,
    },
    {
      kind: 'INSURANCE_CLAIM',
      label: INCIDENT_DOCUMENT_KIND_META['INSURANCE_CLAIM'],
      hint: this.next() ? 'Aviso ou processo' : 'Comunicação ou processo junto à seguradora.',
      required: false,
    },
    {
      kind: 'OTHER',
      label: INCIDENT_DOCUMENT_KIND_META['OTHER'],
      hint: this.next() ? '' : 'Qualquer outro arquivo do sinistro.',
      required: false,
    },
  ];

  protected readonly ops: DocumentsCardOps = {
    ownsErrors: true,
    list: () => this.incidentsService.listDocuments(this.incidentId()),
    upload: (kind, file) =>
      this.incidentsService.uploadDocument(this.incidentId(), kind as IncidentDocumentKind, file, ownedErrors()),
    remove: (doc) => this.incidentsService.deleteDocument(this.incidentId(), doc.id, ownedErrors()),
    signedUrl: (doc) => this.incidentsService.documentSignedUrl(this.incidentId(), doc.id),
  };
}
