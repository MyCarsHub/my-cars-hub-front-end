import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { PaintedCard, PaintedTone } from '../../../components/core/painted-card/painted-card';
import { MAX_DOCUMENT_LABEL } from '../../../components/documents/document-file-rules';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { RentalDocumentDto, SignatureStatus } from '../../../types/rental.types';
import { formatDate } from '../rental-format';
import { contractSizeLabel } from './contract-file';
import { ContractPaper, PaperBadge } from './contract-paper';
import { UploadBar } from './upload-bar';

interface ContractBlock {
  readonly tone: PaintedTone;
  readonly title: string;
  readonly text: string;
  readonly badge: PaperBadge;
}

const READY: ContractBlock = {
  tone: 'white',
  title: 'Contrato pronto',
  text: 'Confira o texto e mande para assinar.',
  badge: 'done',
};
const BLOCK: Partial<Record<SignatureStatus, ContractBlock>> = {
  PENDING: {
    tone: 'blue',
    title: 'Falta a assinatura',
    text: 'Aguardando signatários assinarem.',
    badge: 'wait',
  },
  SIGNED: {
    tone: 'green',
    title: 'Tudo assinado',
    text: 'Contrato assinado por todos os signatários.',
    badge: 'done',
  },
};

/**
 * The contract inside the progress of the rental, in the new look. It only draws: the file, the
 * signature and every call stay in `RentalContractCard`, which feeds it and listens to it.
 */
@Component({
  selector: 'app-rental-contract-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, Button, ContractPaper, DataListMenuItem, Icon, PaintedCard, UploadBar],
  host: { class: 'block space-y-3' },
  template: `
    @if (loading()) {
      <div class="space-y-3" aria-busy="true">
        <p class="text-sm text-fg-muted" role="status">Buscando o contrato...</p>
        <div class="h-37 rounded-inner bg-placeholder-fill motion-safe:animate-pulse"></div>
        <div class="h-16 rounded-inner bg-placeholder-fill motion-safe:animate-pulse"></div>
      </div>
    } @else {
      @if (contract(); as file) {
        @if (block(); as b) {
          <app-painted-card
            class="relative overflow-hidden"
            [tone]="b.tone"
            data-testid="contract-block"
          >
            <div class="flex items-center gap-4">
              <div class="min-w-0 flex-1">
                <p class="text-xl/7 font-medium">{{ b.title }}</p>
                <p class="mt-1.5 text-sm">{{ b.text }}</p>
              </div>
              <app-contract-paper class="-my-1 mr-3" [badge]="b.badge" />
            </div>
          </app-painted-card>
        }
        @if (note(); as text) {
          <p class="flex gap-3 rounded-inner bg-canvas p-4 text-sm text-fg-body">
            <app-icon name="info" [size]="20" class="mt-0.5 flex-none text-fg-muted" />
            {{ text }}
          </p>
        }
        <div
          data-testid="contract-file-row"
          class="flex items-center gap-3 rounded-inner bg-canvas p-4 pr-2"
        >
          <span
            class="grid size-9 flex-none place-items-center rounded-full bg-surface-strong text-fg"
          >
            <app-icon name="file" [size]="20" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="text-base text-fg">Contrato</p>
            <p class="text-sm text-fg-muted tabular-nums">{{ fileLine(file) }}</p>
          </div>
          <app-actions-menu
            label="Ações do contrato"
            heading="Contrato"
            [subtitle]="fileLine(file)"
          >
            <button
              type="button"
              dataListMenuItem
              [disabled]="downloading()"
              (click)="download.emit()"
            >
              <app-icon name="download" [size]="24" />{{
                downloading() ? 'Baixando...' : 'Baixar contrato'
              }}
            </button>
            <button type="button" dataListMenuItem (click)="open.emit()">
              <app-icon name="eye" [size]="24" />Abrir contrato
            </button>
            @if (canReplace() && !uploading()) {
              <button type="button" dataListMenuItem (click)="pick.emit()">
                <app-icon name="swap" [size]="24" />Substituir contrato
              </button>
            }
            @if (canMarkSigned()) {
              <button
                type="button"
                dataListMenuItem
                [disabled]="markingSigned()"
                (click)="markSigned.emit()"
              >
                <app-icon name="check" [size]="24" />Já Assinado
              </button>
            }
            @if (canRemove()) {
              <button type="button" dataListMenuItem="danger" (click)="remove.emit()">
                <app-icon name="trash" [size]="24" />Remover
              </button>
            }
          </app-actions-menu>
        </div>
      } @else if (!uploading() && !canReplace()) {
        <p class="text-sm text-fg-muted">Nenhum contrato enviado ainda.</p>
      } @else if (!uploading()) {
        <p class="text-sm text-fg-muted">Anexe o contrato (PDF ou DOCX) para este aluguel.</p>
        <button
          type="button"
          class="press flex w-full flex-col items-center rounded-inner border-2 border-dashed border-edge-strong bg-canvas px-4 py-6 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          (click)="pick.emit()"
        >
          <app-contract-paper badge="quiet" />
          <span class="mt-6 text-base font-medium text-fg">Enviar contrato (PDF ou DOCX)</span>
          <span class="mt-0.5 text-sm text-fg-muted">Até {{ limit }}</span>
        </button>
      }

      @if (uploading()) {
        <div class="rounded-inner bg-canvas p-4">
          <p class="mb-3 text-sm text-fg-body" role="status">Enviando contrato...</p>
          <app-upload-bar />
        </div>
        <button appButton="neutral" type="button" full (click)="cancelUpload.emit()">
          <app-icon name="close" [size]="20" />Cancelar
        </button>
      } @else if (contract()) {
        <div class="grid gap-2 sm:flex sm:flex-wrap">
          @if (canRequest()) {
            <button appButton="contrast" type="button" (click)="request.emit()">
              <app-icon [name]="resend() ? 'refresh' : 'edit'" [size]="20" />
              {{ resend() ? 'Reenviar para assinatura' : 'Solicitar assinatura' }}
            </button>
          }
          @if (canMarkSigned()) {
            <button
              appButton="outline"
              type="button"
              [disabled]="markingSigned()"
              (click)="markSigned.emit()"
            >
              <app-icon name="check" [size]="20" />Já Assinado
            </button>
          }
          @if (status() === 'SIGNED') {
            <button
              appButton="contrast"
              type="button"
              [phase]="downloading() ? 'busy' : 'idle'"
              (click)="download.emit()"
            >
              <app-icon name="download" [size]="20" />Baixar contrato
            </button>
          }
          @if (status() === 'PENDING') {
            <button appButton="outline" type="button" (click)="open.emit()">Ver contrato</button>
          }
        </div>
      }
    }
  `,
})
export class RentalContractNext {
  readonly loading = input(false);
  readonly contract = input<RentalDocumentDto | null>(null);
  readonly status = input<SignatureStatus | null>(null);
  readonly fileType = input('PDF');
  readonly uploading = input(false);
  readonly downloading = input(false);
  readonly canReplace = input(false);
  readonly canRemove = input(false);
  readonly canRequest = input(false);
  readonly canMarkSigned = input(false);
  readonly markingSigned = input(false);

  readonly pick = output<void>();
  readonly cancelUpload = output<void>();
  readonly download = output<void>();
  readonly open = output<void>();
  readonly remove = output<void>();
  readonly request = output<void>();
  readonly markSigned = output<void>();

  protected readonly limit = MAX_DOCUMENT_LABEL;

  protected readonly resend = computed(
    () => this.status() === 'REFUSED' || this.status() === 'EXPIRED',
  );
  protected readonly block = computed<ContractBlock | null>(() => {
    const status = this.status();
    if (status === 'NOT_REQUIRED') return this.contract()?.generated ? READY : null;
    return (status && BLOCK[status]) ?? null;
  });
  protected readonly note = computed(() =>
    this.status() === 'REFUSED'
      ? 'Confira o que precisa mudar e envie de novo. O contrato recusado pode ser trocado.'
      : null,
  );

  protected fileLine(file: RentalDocumentDto): string {
    const size = contractSizeLabel(file.sizeBytes).replace('.', ',');
    return `${this.fileType()}, ${size}, enviado em ${formatDate(file.createdDate)}`;
  }
}
