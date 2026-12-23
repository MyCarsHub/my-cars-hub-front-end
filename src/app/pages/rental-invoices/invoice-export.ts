import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../components/core/button/button';
import { Icon } from '../../components/core/icon/icon';
import { IconRow } from '../../components/core/icon-row/icon-row';
import { downloadBlob } from '../../components/lists/data-list/data-list-csv';
import { OptionGroup } from '../../components/option-group/option-group';
import {
  parseApiError,
  refusalMessage,
  serverSentence,
  withReadableBody,
} from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { RentalInvoicesService } from '../../services/rental-invoices.service';
import { csvRowCount, monthWord } from '../../utils/rental-invoices-view';
import { InvoiceGreenCard } from './invoice-green-card';

const FAILED = 'Não foi possível gerar a planilha agora. Tente de novo.';

/** A planilha pronta, só na memória e só até a folha fechar: ela leva CPF e endereço. */
interface ReadyFile {
  readonly blob: Blob;
  readonly name: string;
  readonly rows: number;
}

/** "Baixar planilha": o mês inteiro ou só o que falta, para o contador. */
@Component({
  selector: 'app-invoice-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, Icon, IconRow, InvoiceGreenCard, OptionGroup],
  template: `
    <app-bottom-sheet
      [title]="ready() ? 'Planilha pronta' : 'Planilha de ' + word()"
      [subtitle]="ready() ? null : 'Para enviar ao seu contador'"
      [hideTitle]="!!ready()"
      [closable]="!ready()"
      [busy]="loading()"
      (closed)="leave()"
    >
      @if (ready(); as file) {
        <app-invoice-green-card
          role="status"
          data-testid="invoice-export-done"
          heading="Planilha pronta"
          [text]="readyText()"
        />
      } @else {
        <div class="grid gap-3.5">
          <app-option-group
            ariaLabel="O que vai na planilha"
            testId="invoice-export"
            [columns]="1"
            [options]="options"
            [value]="[scope()]"
            (valueChange)="scope.set($event[0] === 'PENDING' ? 'PENDING' : 'ALL')"
          />
          <p class="text-sm text-fg-muted text-pretty">
            Caução, atraso e multas vão no fim, marcadas para o contador conferir.
          </p>
          <app-icon-row
            boxed
            icon="lock"
            title="A planilha leva CPF e endereço dos motoristas. Envie só para quem cuida das suas notas."
          />
          @if (failure(); as text) {
            <app-icon-row
              boxed
              failed
              icon="alert"
              role="alert"
              data-testid="invoice-export-failed"
              [title]="text"
            />
          }
        </div>
      }
      <div sheetFooter class="grid gap-2.5 pt-3">
        @if (ready() || denied()) {
          @if (canShare()) {
            <button
              type="button"
              appButton="contrast"
              full
              data-testid="invoice-export-share"
              [phase]="sharing() ? 'busy' : 'idle'"
              (click)="share()"
            >
              <app-icon name="upload" [size]="20" /> Enviar para o contador
            </button>
          }
          <button type="button" appButton="neutral" full (click)="sheet().requestClose()">
            Fechar
          </button>
        } @else {
          <button
            type="button"
            appButton
            full
            data-testid="invoice-export-save"
            [phase]="loading() ? 'busy' : 'idle'"
            (click)="download()"
          >
            <app-icon name="download" [size]="20" /> Baixar planilha
          </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class InvoiceExport {
  private readonly api = inject(RentalInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly nav = inject(DOCUMENT).defaultView?.navigator;

  readonly month = input.required<string>();
  /** Celular e tablet: a planilha também pode ir direto para um app. */
  readonly shares = input(false);
  readonly closed = output<void>();

  protected readonly options = [
    { value: 'ALL', label: 'Tudo do mês, com o que já foi emitido' },
    { value: 'PENDING', label: 'Só o que falta emitir' },
  ];
  protected readonly scope = signal<'ALL' | 'PENDING'>('ALL');
  protected readonly loading = signal(false);
  protected readonly failure = signal<string | null>(null);
  /** Sem permissão: o motivo fica, e não há o que tentar de novo. */
  protected readonly denied = signal(false);
  protected readonly sharing = signal(false);
  protected readonly ready = signal<ReadyFile | null>(null);
  protected readonly word = computed(() => monthWord(this.month()));
  protected readonly readyText = computed(() => {
    const file = this.ready();
    if (!file) return '';
    return `${file.name}\n${file.rows} ${file.rows === 1 ? 'linha' : 'linhas'}, abre no Excel.`;
  });
  private readonly shareData = computed<ShareData | null>(() => {
    const file = this.ready();
    if (!file || typeof File === 'undefined') return null;
    return { files: [new File([file.blob], file.name, { type: 'text/csv' })] };
  });
  protected readonly canShare = computed(() => {
    const data = this.shareData();
    return this.shares() && !!data && !!this.nav?.share && !!this.nav.canShare?.(data);
  });

  protected readonly sheet = viewChild.required(BottomSheet);
  private request = Subscription.EMPTY;
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.forget());
  }

  protected download(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failure.set(null);
    const name = `notas-${this.month()}.csv`;
    this.request = this.api.export(this.month(), this.scope()).subscribe({
      next: (blob) => void this.save(blob, name),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        void this.refused(err);
      },
    });
  }

  private async save(blob: Blob, name: string): Promise<void> {
    try {
      const rows = csvRowCount(await blob.text());
      if (this.gone) return;
      downloadBlob(name, blob);
      this.ready.set({ blob, name, rows });
    } catch {
      // Sem o erro no aviso nem no console: o arquivo leva CPF e endereço.
      this.failure.set(FAILED);
    } finally {
      this.loading.set(false);
    }
  }

  private async refused(err: unknown): Promise<void> {
    const readable = await withReadableBody(err);
    if (this.gone) return;
    const refusal = refusalMessage(readable);
    const { status } = parseApiError(readable);
    // Um 409 ou 429 também explica o que houve; de um 5xx a frase é a nossa.
    const said = status >= 400 && status < 500 ? serverSentence(readable) : null;
    this.denied.set(refusal !== null);
    this.failure.set(refusal ?? said ?? FAILED);
    this.loading.set(false);
  }

  protected async share(): Promise<void> {
    const data = this.shareData();
    if (!data || !this.nav || this.sharing()) return;
    this.sharing.set(true);
    try {
      await this.nav.share(data);
    } catch {
      // Fechar a folha de apps não é erro, e o arquivo já foi baixado.
    } finally {
      this.sharing.set(false);
    }
  }

  protected leave(): void {
    this.forget();
    this.closed.emit();
  }

  private forget(): void {
    this.gone = true;
    this.request.unsubscribe();
    this.ready.set(null);
  }
}
