import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { formatBrl } from '../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  ServiceInvoiceIssueData,
  ServiceInvoiceItem,
} from '../../../types/admin-service-invoice.types';
import { AdminServiceInvoicesService } from './admin-service-invoices.service';
import {
  EMISSOR_NACIONAL_URL,
  dayMonth,
  emissorAmount,
  fileSize,
  pdfProblem,
} from './service-invoice-copy';

/** Um campo copiável do Emissor. `copy` nulo = só leitura (endereço que falta). */
interface CopyField {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly copy: string | null;
  readonly mono?: boolean;
  readonly missing?: boolean;
}

const COPIED_MS = 1600;

/**
 * Emitir a nota de UMA fatura paga: os dados para copiar no Emissor Nacional, o link do Emissor,
 * o número e o PDF da nota, e os dois desfechos ("Enviar para a locadora" ou "Salvar sem
 * enviar"). O mesmo conteúdo serve à folha do celular e ao painel lateral do desktop.
 */
@Component({
  selector: 'app-service-invoice-issue',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './service-invoice-issue.html',
})
export class ServiceInvoiceIssue {
  private readonly api = inject(AdminServiceInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly document = inject(DOCUMENT);

  readonly item = input.required<ServiceInvoiceItem>();
  /** `nota_fiscal.gerir`: sem ela a parte de anexar, enviar e salvar não aparece. */
  readonly canManage = input(true);
  /** `send` = foi enviada; `false` = só salva. A página recarrega e fecha. */
  readonly finished = output<boolean>();
  readonly busyChange = output<boolean>();

  protected readonly emissorUrl = EMISSOR_NACIONAL_URL;
  protected readonly data = signal<ServiceInvoiceIssueData | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly file = signal<File | null>(null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly saving = signal<'send' | 'save' | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly copied = signal<string | null>(null);
  protected readonly noteNumber = signal('');

  protected readonly paidDay = computed(() => dayMonth(this.item().paidAt));
  protected readonly inputId = `nf-pdf-${Math.random().toString(36).slice(2, 9)}`;
  protected readonly numberId = `${this.inputId}-n`;

  protected readonly fields = computed<CopyField[]>(() => {
    const d = this.data();
    if (!d) return [];
    const docLabel = this.item().documentType === 'CPF' ? 'CPF' : 'CNPJ';
    const out: CopyField[] = [
      { key: 'name', label: 'Cliente', value: d.companyName, copy: d.companyName },
    ];
    if (d.document)
      out.push({
        key: 'document',
        label: docLabel,
        value: d.document,
        copy: d.document,
        mono: true,
      });
    if (d.missingAddress || !d.address) {
      out.push({
        key: 'address',
        label: 'Endereço',
        value: 'Falta no cadastro da empresa',
        copy: null,
        missing: true,
      });
    } else {
      out.push({ key: 'address', label: 'Endereço', value: d.address, copy: d.address });
    }
    out.push({
      key: 'service',
      label: 'Serviço',
      value: d.serviceDescription,
      copy: d.serviceDescription,
    });
    out.push({
      key: 'amount',
      label: 'Valor',
      value: formatBrl(d.amountCents),
      copy: emissorAmount(d.amountCents),
      mono: true,
    });
    return out;
  });

  protected readonly fileDetail = computed(() => {
    const f = this.file();
    if (!f) return '';
    const number = this.noteNumber().trim();
    return number ? `Nota nº ${number} · ${fileSize(f.size)}` : fileSize(f.size);
  });

  protected readonly recipient = computed(() => this.data()?.recipientEmail ?? null);
  /**
   * Sem endereço no cadastro a nota não sai (o servidor responde 409): os dois desfechos ficam
   * desligados até a locadora completar o endereço.
   */
  protected readonly addressMissing = computed(
    () => this.item().missingAddress === true || this.data()?.missingAddress === true,
  );
  protected readonly canSend = computed(
    () => !!this.file() && !!this.recipient() && !this.addressMissing() && this.saving() === null,
  );
  protected readonly canSave = computed(
    () => !!this.file() && !this.addressMissing() && this.saving() === null,
  );

  private loadSub: Subscription | null = null;
  private saveSub: Subscription | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const id = this.item().paymentId;
      untracked(() => this.reset(id));
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadSub?.unsubscribe();
      this.saveSub?.unsubscribe();
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
    });
  }

  protected onNumber(event: Event): void {
    this.noteNumber.set((event.target as HTMLInputElement | null)?.value ?? '');
  }

  protected retry(): void {
    this.load(this.item().paymentId);
  }

  protected async copy(field: CopyField): Promise<void> {
    if (!field.copy) return;
    const clipboard = this.document.defaultView?.navigator?.clipboard;
    try {
      if (!clipboard?.writeText) throw new Error('sem clipboard');
      await clipboard.writeText(field.copy);
      this.copied.set(field.key);
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(null), COPIED_MS);
    } catch {
      // Nunca finge que copiou: entrega o valor por escrito.
      this.notify.warning(`Não foi possível copiar. ${field.label}: ${field.copy}`);
    }
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const chosen = input?.files?.[0] ?? null;
    if (input) input.value = '';
    if (!chosen) return;
    this.pickFile(chosen);
  }

  private pickFile(file: File): void {
    const problem = pdfProblem(file);
    this.fileError.set(problem);
    this.saveError.set(null);
    if (!problem) this.file.set(file);
  }

  protected submit(send: boolean): void {
    const file = this.file();
    if (!file || !this.canManage() || this.saving() !== null || this.addressMissing()) return;
    if (send && !this.recipient()) return;
    this.saving.set(send ? 'send' : 'save');
    this.saveError.set(null);
    this.busyChange.emit(true);
    this.saveSub?.unsubscribe();
    this.saveSub = this.api
      .attach(this.item().paymentId, { file, noteNumber: this.noteNumber(), send })
      .subscribe({
        next: (saved) => {
          this.saving.set(null);
          this.busyChange.emit(false);
          // Falha do e-mail não vira erro: o servidor salva a nota e devolve a linha como SAVED.
          if (send && saved?.status === 'SAVED') {
            this.notify.warning('Nota salva, mas o e-mail não saiu. Use Reenviar no menu.');
          } else {
            this.notify.success(
              send ? `Nota enviada para ${this.recipient()}.` : 'Nota salva sem enviar.',
            );
          }
          this.finished.emit(send);
        },
        error: (err: unknown) => {
          this.saving.set(null);
          this.busyChange.emit(false);
          this.saveError.set(
            this.apiErrors.messageFor(
              err,
              send
                ? 'Não foi possível enviar a nota. Tente de novo.'
                : 'Não foi possível salvar a nota. Tente de novo.',
            ),
          );
        },
      });
  }

  private reset(paymentId: string): void {
    this.file.set(null);
    this.fileError.set(null);
    this.saveError.set(null);
    this.saving.set(null);
    this.copied.set(null);
    this.noteNumber.set('');
    this.saveSub?.unsubscribe();
    this.load(paymentId);
  }

  private load(paymentId: string): void {
    this.loadSub?.unsubscribe();
    this.data.set(null);
    this.loading.set(true);
    this.loadError.set(null);
    this.loadSub = this.api.issueData(paymentId).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.loadError.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar os dados da nota.'),
        );
      },
    });
  }
}
