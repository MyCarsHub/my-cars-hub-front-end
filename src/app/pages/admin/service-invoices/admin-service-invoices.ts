import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PillTabs, type PillTabOption } from '../../../components/core/pill-tabs/pill-tabs';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { formatBrl } from '../../../pipes/brl.pipe';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  ServiceInvoiceFilter,
  ServiceInvoiceItem,
  ServiceInvoiceList,
} from '../../../types/admin-service-invoice.types';
import { AdminServiceInvoicesService } from './admin-service-invoices.service';
import {
  dayMonth,
  itemChip,
  pdfProblem,
  planOrNote,
  rowDetail,
  stripeInvoiceUrl,
} from './service-invoice-copy';
import { ServiceInvoiceIssue } from './service-invoice-issue';

/** Painel lateral no lugar da folha a partir daqui (o mesmo corte `lg` do shell). */
const WIDE_QUERY = '(min-width: 1024px)';

/**
 * Notas fiscais (admin, fase 1): uma nota por fatura de assinatura paga. O Dono emite no Emissor
 * Nacional, anexa o PDF aqui e a locadora recebe por e-mail e vê na página Assinatura.
 *
 * Celular: lista, e a fatura que falta nota abre a folha de baixo. Desktop (≥ lg): a mesma lista
 * com um painel ao lado, a página na largura toda. Toda ação de uma linha mora no ⋮.
 *
 * O painel NÃO abre sozinho na primeira fatura: os dados do Emissor trazem o documento completo
 * e cada leitura grava trilha de auditoria, então só abrem quando o Dono escolhe a linha.
 */
@Component({
  selector: 'app-admin-service-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BackLink,
    BottomSheet,
    ConfirmDialog,
    DataList,
    DataListActions,
    DataListCell,
    DataListMenuItem,
    DefaultPageLayout,
    KpiCard,
    PageCard,
    PillTabs,
    ServiceInvoiceIssue,
  ],
  templateUrl: './admin-service-invoices.html',
})
export class AdminServiceInvoices {
  private readonly api = inject(AdminServiceInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly preview = inject(DocumentPreviewService);
  private readonly caps = inject(AdminCapabilitiesService);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly sheet = viewChild(BottomSheet);
  private readonly replaceInput = viewChild<ElementRef<HTMLInputElement>>('replaceInput');

  protected readonly filter = signal<ServiceInvoiceFilter>('PENDING');
  protected readonly list = signal<ServiceInvoiceList | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  /** A fatura sendo emitida (folha no celular, painel no desktop). */
  protected readonly selected = signal<ServiceInvoiceItem | null>(null);
  protected readonly issueBusy = signal(false);
  /** Desktop: painel ao lado da lista em vez da folha. */
  protected readonly wide = signal(false);

  /**
   * Ler a lista pede `ver`; todo o resto (dados do Emissor, anexar, enviar, trocar, cancelar e até
   * o PDF) pede `nota_fiscal.gerir`, só do Dono. Sem ela a página é só leitura: nenhum botão de
   * ação aparece, e o ⋮ fica só com "Ver fatura" (link da Stripe, fora do nosso servidor).
   */
  protected readonly canManage = computed(() => this.caps.can('nota_fiscal.gerir'));
  /** Quais linhas desenham o ⋮: tudo para quem gerencia; senão só as que têm a fatura da Stripe. */
  protected readonly rowHasActions = computed(() => {
    const can = this.canManage();
    return (i: ServiceInvoiceItem): boolean => can || !!i.stripeInvoiceId;
  });

  protected readonly cancelling = signal<ServiceInvoiceItem | null>(null);
  protected readonly cancelBusy = signal(false);
  /** A linha cujo PDF está sendo trocado (o seletor de arquivo é um só, escondido). */
  private replacing: ServiceInvoiceItem | null = null;

  protected readonly items = computed(() => this.list()?.items ?? []);
  protected readonly summary = computed(() => this.list()?.summary ?? null);
  protected readonly pendingAmount = computed(() => {
    const s = this.summary();
    return s ? `${formatBrl(s.pendingAmountCents)} a emitir` : null;
  });

  protected readonly tabs = computed<PillTabOption<ServiceInvoiceFilter>[]>(() => {
    const pending = this.summary()?.pendingCount;
    return [
      { value: 'PENDING', label: 'Faltam', count: pending ?? undefined, testId: 'nf-tab-pending' },
      { value: 'SENT', label: 'Enviadas', testId: 'nf-tab-sent' },
      { value: 'ALL', label: 'Todas', testId: 'nf-tab-all' },
    ];
  });

  protected readonly emptyText = computed(() => {
    switch (this.filter()) {
      case 'PENDING':
        return 'Nenhuma fatura paga sem nota. Tudo emitido.';
      case 'SENT':
        return 'Nenhuma nota enviada ainda.';
      default:
        return 'Nenhuma fatura paga ainda.';
    }
  });

  protected readonly columns: readonly DataListColumn<ServiceInvoiceItem>[] = [
    { key: 'company', header: 'Empresa', primary: true, value: (i) => i.companyName },
    { key: 'paidAt', header: 'Fatura', value: (i) => dayMonth(i.paidAt) },
    { key: 'plan', header: 'Plano ou nota', optional: true, value: (i) => planOrNote(i) },
    {
      key: 'status',
      header: 'Nota',
      kind: 'status',
      value: (i) => itemChip(i).label,
      tone: (i) => itemChip(i).tone,
    },
    { key: 'amount', header: 'Valor', kind: 'money-cents', end: true, value: (i) => i.amountCents },
  ];

  protected readonly rowId = (i: ServiceInvoiceItem): string => i.paymentId;
  protected readonly actionsLabel = (i: ServiceInvoiceItem): string =>
    `Ações da nota de ${i.companyName}`;

  private loadSub: Subscription | null = null;

  constructor() {
    effect(() => {
      const filter = this.filter();
      untracked(() => this.load(filter));
    });
    this.watchWidth();
    inject(DestroyRef).onDestroy(() => this.loadSub?.unsubscribe());
  }

  protected setFilter(filter: ServiceInvoiceFilter): void {
    this.filter.set(filter);
  }

  protected reload(): void {
    this.load(this.filter());
  }

  protected detail(item: ServiceInvoiceItem): string {
    return rowDetail(item);
  }

  protected sentLine(item: ServiceInvoiceItem): string {
    if (!item.sentAt) return 'Ainda não enviada';
    return item.sentTo
      ? `Enviada em ${dayMonth(item.sentAt)} para ${item.sentTo}`
      : `Enviada em ${dayMonth(item.sentAt)}`;
  }

  protected invoiceLine(item: ServiceInvoiceItem): string {
    return `Abre a fatura de ${dayMonth(item.paidAt)} no Stripe`;
  }

  /** A fatura no painel da Stripe; `null` sem o id (o item some do ⋮). */
  protected invoiceUrl(item: ServiceInvoiceItem): string | null {
    return stripeInvoiceUrl(item.stripeInvoiceId);
  }

  protected canIssue(item: ServiceInvoiceItem): boolean {
    return this.canManage() && (item.status === 'PENDING' || item.status === 'CANCELLED');
  }

  protected hasPdf(item: ServiceInvoiceItem): boolean {
    return this.canManage() && item.status !== 'PENDING';
  }

  protected isLive(item: ServiceInvoiceItem): boolean {
    return this.canManage() && (item.status === 'SENT' || item.status === 'SAVED');
  }

  /** Toque na linha: a que falta nota abre a emissão; as demais agem só pelo ⋮. */
  protected onRow(item: ServiceInvoiceItem): void {
    if (this.canIssue(item)) this.openIssue(item);
  }

  protected openIssue(item: ServiceInvoiceItem): void {
    this.selected.set(item);
  }

  protected closeIssue(): void {
    this.selected.set(null);
    this.issueBusy.set(false);
  }

  protected onIssued(): void {
    const sheet = this.sheet();
    if (sheet && !this.wide()) sheet.requestClose(true);
    else this.closeIssue();
    this.reload();
  }

  protected openPdf(item: ServiceInvoiceItem): void {
    const number = item.noteNumber ? `-${item.noteNumber}` : '';
    this.preview.open({
      source: () => this.api.pdfUrl(item.paymentId),
      fileName: `nota-fiscal${number}-${item.companyName}.pdf`,
      title: item.noteNumber ? `Nota nº ${item.noteNumber}` : 'Nota fiscal',
      caption: item.companyName,
      errorMessage: 'Não foi possível abrir o PDF da nota.',
    });
  }

  protected resend(item: ServiceInvoiceItem): void {
    this.api.resend(item.paymentId).subscribe({
      next: () => {
        this.notify.success(
          item.sentTo ? `E-mail enviado para ${item.sentTo}.` : 'E-mail enviado.',
        );
        this.reload();
      },
      error: (err: unknown) =>
        this.notify.error(
          this.apiErrors.messageFor(err, 'Não foi possível enviar o e-mail. Tente de novo.'),
        ),
    });
  }

  protected askReplace(item: ServiceInvoiceItem): void {
    this.replacing = item;
    this.replaceInput()?.nativeElement.click();
  }

  protected onReplaceFile(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0] ?? null;
    if (input) input.value = '';
    const item = this.replacing;
    this.replacing = null;
    if (file && item) this.replacePdf(item, file);
  }

  /** Troca o PDF de uma nota; não reenvia o e-mail. */
  private replacePdf(item: ServiceInvoiceItem, file: File): void {
    const problem = pdfProblem(file);
    if (problem) {
      this.notify.warning(problem);
      return;
    }
    this.api.replacePdf(item.paymentId, file).subscribe({
      next: () => {
        this.notify.success('PDF da nota trocado.');
        this.reload();
      },
      error: (err: unknown) =>
        this.notify.error(
          this.apiErrors.messageFor(err, 'Não foi possível trocar o PDF. Tente de novo.'),
        ),
    });
  }

  protected askCancel(item: ServiceInvoiceItem): void {
    this.cancelling.set(item);
  }

  protected cancelMessage(): string {
    const item = this.cancelling();
    if (!item) return '';
    const number = item.noteNumber ? `a nota nº ${item.noteNumber}` : 'a nota';
    return (
      `Cancele ${number} de ${item.companyName} no Emissor Nacional antes. ` +
      'Aqui ela fica marcada como cancelada e some da página Assinatura da locadora.'
    );
  }

  protected confirmCancel(): void {
    const item = this.cancelling();
    if (!item || this.cancelBusy()) return;
    this.cancelBusy.set(true);
    this.api.cancel(item.paymentId).subscribe({
      next: () => {
        this.cancelBusy.set(false);
        this.cancelling.set(null);
        this.notify.success('Nota marcada como cancelada.');
        this.reload();
      },
      error: (err: unknown) => {
        this.cancelBusy.set(false);
        this.notify.error(
          this.apiErrors.messageFor(err, 'Não foi possível marcar como cancelada.'),
        );
      },
    });
  }

  protected dismissCancel(): void {
    if (!this.cancelBusy()) this.cancelling.set(null);
  }

  private load(filter: ServiceInvoiceFilter): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.loadSub = this.api.list(filter).subscribe({
      next: (list) => {
        this.list.set(list);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.list.set(null);
        this.error.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar as notas fiscais.'),
        );
      },
    });
  }

  private watchWidth(): void {
    const view = this.document.defaultView;
    if (!this.isBrowser || typeof view?.matchMedia !== 'function') return;
    const query = view.matchMedia(WIDE_QUERY);
    this.wide.set(query.matches);
    const onChange = (event: MediaQueryListEvent): void => this.wide.set(event.matches);
    query.addEventListener?.('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener?.('change', onChange));
  }
}
