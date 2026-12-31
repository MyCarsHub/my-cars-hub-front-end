import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Icon } from '../../../components/core/icon/icon';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { BillingService } from '../../../services/billing.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { UiNext } from '../../../services/ui-next.service';
import { BillingInvoice } from '../../../types/billing.types';
import { formatFullDate, parseServerTime } from '../../../utils/server-time';
import { serviceInvoiceNote } from '../../../utils/service-invoice-note';
import { BillingChipTonePipe } from '../billing-chip-tone.pipe';
import { invoiceItemsSummary, quantityOf, signedCents } from '../billing-charges';
import { brandName, formatCents } from '../billing-format';

/**
 * Faturas da Assinatura (FEAT-0598): tabela no desktop, lista no celular e, ao tocar numa fatura,
 * a folha com os itens do Stripe, a nota fiscal (NFS-e) e o PDF. Saiu de `billing.ts`, que não
 * cresce mais; "Pagar" continua sendo o fluxo da página, pelo `pay`.
 */
@Component({
  selector: 'app-billing-invoices',
  imports: [
    NgTemplateOutlet,
    ActionsMenu,
    BottomSheet,
    Icon,
    ListGroup,
    ListRow,
    KvList,
    StatusChip,
    BillingChipTonePipe,
  ],
  templateUrl: './billing-invoices.html',
  styleUrls: ['../billing-kit.css', './billing-invoices.css', '../next/billing-rows.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingInvoices {
  private readonly externalNav = inject(ExternalNavigationService);
  private readonly documentPreview = inject(DocumentPreviewService);
  private readonly billingService = inject(BillingService);
  /** Visual novo: uma lista só, com as ações de cada fatura nos três pontos. */
  protected readonly next = inject(UiNext).on;

  readonly invoices = input<BillingInvoice[]>([]);
  readonly loaded = input(false, { transform: booleanAttribute });
  /** A Stripe não respondeu: lista vazia não quer dizer que não há fatura. */
  readonly unread = input(false);
  protected readonly emptyText = computed(() => {
    if (!this.loaded()) return 'Carregando faturas…';
    return this.unread() ? 'Não conseguimos ler as faturas agora.' : 'Nenhuma fatura ainda.';
  });
  /** "Plano Starter · mensal": a coluna Itens quando a fatura não trouxe as linhas. */
  readonly description = input('');
  /** A empresa pode pagar a fatura em aberto agora (gerente, devendo, com Pix ou cartão). */
  readonly payable = input(false, { transform: booleanAttribute });
  /** "Pagar" numa fatura em aberto: o mesmo fluxo do "Pagar" do topo. */
  readonly pay = output<void>();

  protected readonly recent = computed(() => this.invoices().slice(0, 3));
  protected readonly showAll = signal(false);
  protected readonly selected = signal<BillingInvoice | null>(null);
  private readonly allButton = viewChild<ElementRef<HTMLButtonElement>>('allButton');

  protected readonly detail = computed(() => {
    const inv = this.selected();
    if (!inv) return null;
    return {
      inv,
      title: `Fatura de ${this.invoiceDate(inv)}`,
      lines: (inv.lines ?? []).map((l) => ({
        label: l.description || 'Item',
        qty: l.quantity != null && l.quantity > 1 ? quantityOf(l.kind, l.quantity) : null,
        amount: signedCents(l.amountCents),
      })),
      totalLabel: inv.status === 'PAID' ? 'Total pago' : 'Total',
      documents: this.documentsOf(inv),
      canPay: this.canPay(inv),
      // Só quando o servidor diz qual é; com nota para baixar, o botão já fala por ela.
      note:
        inv.serviceInvoiceState && !inv.serviceInvoiceAvailable ? serviceInvoiceNote(inv) : null,
    };
  });

  protected invoiceDate(inv: BillingInvoice): string {
    return formatFullDate(parseServerTime(inv.createdAt));
  }

  protected invoiceAmount(inv: BillingInvoice): string {
    return formatCents(inv.amountCents);
  }

  protected invoiceStatus(inv: BillingInvoice): string {
    switch (inv.status) {
      case 'PAID':
        return inv.cardLast4 ? `Paga · ${brandName(inv.cardBrand)} final ${inv.cardLast4}` : 'Paga';
      case 'OPEN':
        return 'Em aberto';
      case 'VOID':
        return 'Cancelada';
      case 'UNCOLLECTIBLE':
        return 'Não paga';
      default:
        return inv.status;
    }
  }

  /** "Paga no Visa 4242", a linha curta do visual novo. */
  protected invoicePaidWith(inv: BillingInvoice): string {
    return inv.status === 'PAID' && inv.cardLast4
      ? `Paga no ${this.invoiceMethod(inv)}`
      : this.invoiceStatus(inv);
  }

  protected invoiceMethod(inv: BillingInvoice): string {
    return inv.cardLast4 ? `${brandName(inv.cardBrand)} ${inv.cardLast4}` : '—';
  }

  protected invoiceItems(inv: BillingInvoice): { text: string; count: string | null } {
    const text = invoiceItemsSummary(inv.lines);
    if (!text) return { text: this.description(), count: null };
    const n = inv.lines!.length; // invoiceItemsSummary só devolve texto com linhas.
    return { text, count: n === 1 ? '1 item' : `${n} itens` };
  }

  protected invoiceChip(inv: BillingInvoice): { cls: 'g' | 'o' | 'n'; label: string } {
    switch (inv.status) {
      case 'PAID':
        return { cls: 'g', label: 'Paga' };
      case 'OPEN':
        return { cls: 'o', label: 'Em aberto' };
      case 'VOID':
        return { cls: 'n', label: 'Cancelada' };
      case 'UNCOLLECTIBLE':
        return { cls: 'n', label: 'Não paga' };
      default:
        return { cls: 'n', label: inv.status };
    }
  }

  protected canPay(inv: BillingInvoice): boolean {
    return inv.status === 'OPEN' && this.payable();
  }

  /**
   * Fatura em aberto: a página de pagamento do Stripe primeiro (é onde se paga); paga: o PDF
   * primeiro. Com os dois links, os dois botões.
   */
  protected documentsOf(inv: BillingInvoice): { label: string; url: string; id: string }[] {
    const pdf = inv.pdfUrl ? { label: 'Baixar PDF', url: inv.pdfUrl, id: 'inv-pdf' } : null;
    const page = inv.hostedUrl
      ? { label: 'Ver fatura', url: inv.hostedUrl, id: 'inv-hosted' }
      : null;
    const order = inv.status === 'OPEN' ? [page, pdf] : [pdf, page];
    return order.filter((d): d is { label: string; url: string; id: string } => d !== null);
  }

  /**
   * Da folha "Ver todas" a linha some com a folha: antes de trocar, o foco vai para "Ver todas",
   * e é para lá que a folha da fatura o devolve ao fechar.
   */
  protected openDetail(inv: BillingInvoice, fromAll = false): void {
    if (fromAll) this.allButton()?.nativeElement.focus();
    this.showAll.set(false);
    this.selected.set(inv);
  }

  protected closeDetail(): void {
    this.selected.set(null);
  }

  protected payFromDetail(): void {
    this.selected.set(null);
    this.pay.emit();
  }

  protected openDocument(url: string): void {
    this.externalNav.openExternal(url);
  }

  /** "Nota fiscal": o PDF da NFS-e no visualizador de documentos (o padrão do app). */
  protected openServiceInvoice(inv: BillingInvoice): void {
    if (!inv.serviceInvoiceAvailable) return;
    const day = this.invoiceDate(inv);
    this.documentPreview.open({
      source: () => this.billingService.serviceInvoiceUrl(inv.ref),
      fileName: `nota-fiscal-${day.replace(/\//g, '-')}.pdf`,
      title: 'Nota fiscal',
      caption: `Fatura de ${day}`,
      errorMessage: 'Não foi possível abrir a nota fiscal. Tente de novo.',
    });
  }
}
