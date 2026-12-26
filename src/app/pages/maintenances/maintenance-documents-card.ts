import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MAX_DOCUMENT_LABEL } from '../../components/documents/document-file-rules';
import {
  DocumentsCard,
  DocumentsCardOps,
  DocumentSlotDef,
} from '../../components/documents/documents-card';
import { ownedErrors } from '../../services/http-errors.context';
import { MaintenancesService } from '../../services/maintenances.service';
import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import {
  MAINTENANCE_DOCUMENT_KIND_META,
  MaintenanceDocumentKind,
} from '../../types/maintenance.types';

/**
 * Documentos da manutenção — wrapper do `DocumentsCard` compartilhado
 * (FIX-0233, adoção do padrão canônico do FIX-0226/0227/0231). A antiga cópia
 * inline das constantes de arquivo morreu aqui: as regras vêm da fonte única
 * (`components/documents/document-file-rules`).
 *
 * REGRA NOVA do FIX-0233 (decisão estrita do usuário): UMA nota fiscal por
 * manutenção — o teto prático vira 2 arquivos (1 NF + 1 Outro). Quem precisa
 * de mais notas registra manutenções POR EVENTO (a válvula de escape que o
 * javadoc do backend descreve). Dado legado com N notas continua visível e
 * removível. O servidor também recusa o kind duplicado (400
 * `fieldErrors.kind`), e essa mensagem cai no banner inline do card.
 */
@Component({
  selector: 'app-maintenance-documents-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [DocumentsCard],
  template: `
    <app-documents-card
      [title]="next() ? title() : 'Documentos anexados'"
      [slotDefs]="slotDefs"
      [ops]="ops"
      [attachable]="can.change()"
      [removable]="can.remove()"
      [showProgress]="!next()"
      (uploadingChange)="uploadingChange.emit($event)"
      [description]="next() ? 'JPG, PNG ou PDF, até ' + maxLabel + ' cada.' : 'Toque em um tipo para anexar os documentos da manutenção. São aceitos PDF, JPG ou PNG até ' + maxLabel + ' cada.'"
    />
  `,
})
export class MaintenanceDocumentsCard {
  protected readonly next = inject(UiNext).on;
  protected readonly maxLabel = MAX_DOCUMENT_LABEL;
  private readonly maintenancesService = inject(MaintenancesService);
  protected readonly can = recordRights('MAINTENANCE');

  readonly maintenanceId = input.required<string>();
  /** O título no visual novo: "Documentos" no detalhe, "Comprovantes" na edição. */
  readonly title = input('Documentos');
  readonly uploadingChange = output<boolean>();

  /** Dois tipos, SEM PORTÃO — lista constante. */
  protected readonly slotDefs: DocumentSlotDef[] = [
    {
      kind: 'NOTA_FISCAL',
      label: MAINTENANCE_DOCUMENT_KIND_META['NOTA_FISCAL'],
      hint: this.next()
        ? 'Uma por manutenção.'
        : 'Uma por manutenção. Para mais notas, registre manutenções por evento.',
      required: true,
      missingNote: 'Falta anexar',
    },
    {
      kind: 'OTHER',
      label: MAINTENANCE_DOCUMENT_KIND_META['OTHER'],
      hint: this.next() ? '' : 'Qualquer outro arquivo da manutenção.',
      required: false,
    },
  ];

  protected readonly ops: DocumentsCardOps = {
    ownsErrors: true,
    list: () => this.maintenancesService.listDocuments(this.maintenanceId()),
    upload: (kind, file) =>
      this.maintenancesService.uploadDocument(
        this.maintenanceId(),
        kind as MaintenanceDocumentKind,
        file,
        ownedErrors(),
      ),
    remove: (doc) => this.maintenancesService.deleteDocument(this.maintenanceId(), doc.id, ownedErrors()),
    signedUrl: (doc) => this.maintenancesService.documentSignedUrl(this.maintenanceId(), doc.id),
  };
}
