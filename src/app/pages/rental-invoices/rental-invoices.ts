import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { Button } from '../../components/core/button/button';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DockStore, offerDockAction } from '../../components/core/dock/dock.store';
import { Icon } from '../../components/core/icon/icon';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { FilterChipGroup } from '../../components/filter-chip-group/filter-chip-group';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListPeriod, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { ListUrl } from '../../components/lists/list-url';
import { PeriodStepper } from '../../components/owner-payouts/period-stepper';
import { VehicleThumb } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { parseApiError } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { injectRentalInvoicesEnabled } from '../../services/rental-invoices-gate';
import { RentalInvoicesService } from '../../services/rental-invoices.service';
import type {
  RentalInvoiceItem,
  RentalInvoiceMarkResult,
  RentalInvoiceMonth,
  RentalInvoiceNext,
  RentalInvoiceRef,
} from '../../types/rental-invoice.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import { EMISSOR_NACIONAL_URL } from '../../utils/nfse-emissor';
import {
  FIRST_INVOICE_MONTH,
  INVOICE_TABS,
  type InvoiceFilters,
  type InvoiceTab,
  NO_DRIVER,
  NO_INVOICE_FILTERS,
  addressableQuery,
  askedMonth,
  carLine,
  carModel,
  chargeMoment,
  chargeStateLine,
  defaultMonth,
  emptyTabCopy,
  filterQuery,
  filtersOn,
  hasNextMonth,
  inInvoiceTab,
  invoiceChip,
  invoiceKpis,
  invoicesFooter,
  isSeparate,
  itemKey,
  markLine,
  mergeMark,
  missingNotice,
  monthWord,
  periodLine,
  resolvedLine,
  shortName,
  undoCopy,
  withoutDueDateLine,
} from '../../utils/rental-invoices-view';
import { mediaQuerySignal } from '../../utils/viewport';
import { InvoiceExport } from './invoice-export';
import { InvoiceFilterSheet } from './invoice-filters';
import { InvoiceGreenCard } from './invoice-green-card';
import { InvoiceNote, type NoteChange, type NoteStep } from './invoice-note';
import { InvoiceSeparate } from './invoice-separate';
import { InvoiceState } from './invoice-state';

/** A nota aberta. `item` é a última versão conhecida da linha, sem CPF nem endereço. */
interface OpenNote {
  readonly ref: RentalInvoiceRef;
  readonly start: NoteStep;
  readonly item: RentalInvoiceItem | null;
}

/** Abaixo disto a lista ao lado da nota não teria largura para as colunas. */
const BESIDE = '(min-width: 84rem)';
/** Com a tabela na tela e sem largura para a coluna do carro. */
const NARROW_TABLE = '(min-width: 64rem) and (max-width: 79.99rem)';
const UNDO_TOAST_MS = 8000;

/**
 * Notas do aluguel: o mês, o que falta emitir e os dados de cada nota prontos para copiar no site do
 * governo. Só anota: não envia nada ao governo e não mexe na cobrança. Todo valor vem pronto do
 * servidor. Chave `RENTAL_INVOICES`, só no visual novo.
 */
@Component({
  selector: 'app-rental-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    Button,
    ConfirmDialog,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    DefaultPageLayout,
    FilterChipGroup,
    Icon,
    InvoiceExport,
    InvoiceFilterSheet,
    InvoiceGreenCard,
    InvoiceNote,
    InvoiceSeparate,
    InvoiceState,
    ListKpiCards,
    ListPeriod,
    ListToolbar,
    PeriodStepper,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  templateUrl: './rental-invoices.html',
})
export class RentalInvoices implements OnInit {
  private readonly api = inject(RentalInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly url = new ListUrl();
  protected readonly dock = inject(DockStore);
  private readonly enabled = injectRentalInvoicesEnabled();
  private readonly wide = mediaQuerySignal(BESIDE);
  private readonly narrow = mediaQuerySignal(NARROW_TABLE);

  private readonly today = todayInBusinessTz();
  protected readonly emissorUrl = EMISSOR_NACIONAL_URL;

  protected readonly month = signal(defaultMonth(this.today));
  protected readonly direction = signal(0);
  protected readonly query = signal('');
  protected readonly tab = signal<InvoiceTab>('');
  protected readonly filters = signal<InvoiceFilters>(NO_INVOICE_FILTERS);
  protected readonly page = signal<RentalInvoiceMonth | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly monthNotice = signal<string | null>(null);
  protected readonly loading = computed(() => this.page() === null && this.error() === null);

  protected readonly note = signal<OpenNote | null>(null);
  protected readonly filtering = signal(false);
  protected readonly exporting = signal(false);
  protected readonly undoing = signal<RentalInvoiceItem | null>(null);
  protected readonly undoBusy = signal(false);

  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly word = computed(() => monthWord(this.month()));
  protected readonly canPrev = computed(
    () => this.month() > (this.page()?.firstMonth ?? FIRST_INVOICE_MONTH),
  );
  protected readonly canNext = computed(() => hasNextMonth(this.month(), this.today));
  protected readonly canManage = computed(() => this.page()?.canManage ?? false);
  protected readonly kpis = computed(() => invoiceKpis(this.page(), this.month()));
  protected readonly filterCount = computed(() => filtersOn(this.filters()));
  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly rows = computed(() =>
    (this.page()?.items ?? []).filter((item) => inInvoiceTab(item, this.tab())),
  );
  protected readonly tabs = computed(() => {
    const tabs = this.page()?.tabs;
    const count = (tab: InvoiceTab): number | null => {
      const key = INVOICE_TABS.find((t) => t.value === tab)?.count;
      return tabs && key ? tabs[key] : null;
    };
    return tabsWithCounts(INVOICE_TABS, count, true);
  });
  /** O que ocupa o lugar da lista. */
  protected readonly view = computed<'loading' | 'error' | 'empty' | 'no-match' | 'list'>(() => {
    if (this.error() !== null) return 'error';
    const page = this.page();
    if (!page) return 'loading';
    if (page.summary.total === 0) return 'empty';
    return page.items.length === 0 && this.searching() ? 'no-match' : 'list';
  });
  protected readonly separate = computed(() => {
    const shown = this.view() === 'empty' || (this.view() === 'list' && this.tab() === '');
    return shown && !this.searching() ? (this.page()?.separate ?? []) : [];
  });
  protected readonly canExport = computed(
    () => this.view() === 'list' || (this.view() === 'empty' && this.separate().length > 0),
  );
  protected readonly beside = computed(() => this.wide() && this.note() !== null);
  protected readonly tight = computed(() => this.beside() || this.narrow());
  protected readonly resolved = computed(() => {
    const s = this.page()?.summary;
    if (!s || s.total === 0 || s.toIssue > 0) return null;
    return resolvedLine(s.issued, s.notNeeded);
  });
  protected readonly emptyTab = computed(() =>
    this.filterCount() > 0
      ? { title: 'Nenhuma cobrança com estes filtros', text: 'Mude os filtros para ver as outras.' }
      : emptyTabCopy(this.tab(), this.month()),
  );
  protected readonly footer = computed(() =>
    invoicesFooter(this.rows(), this.tab(), this.month()),
  );
  protected readonly undated = computed(() =>
    withoutDueDateLine(this.page()?.withoutDueDate ?? 0),
  );
  protected readonly selectedKey = computed(() => {
    const note = this.note();
    return note && this.beside() ? itemKey(note.ref) : null;
  });
  protected readonly undoText = computed(() => {
    const item = this.undoing();
    return item ? undoCopy(item) : { title: '', message: '' };
  });

  /** Tabela estreita (nota ao lado, ou janela pequena): sai a coluna do carro, e a placa vai sob o nome. */
  protected readonly columns = computed<readonly DataListColumn<RentalInvoiceItem>[]>(() => {
    const compact = this.tight();
    const all: (DataListColumn<RentalInvoiceItem> | null)[] = [
      { key: 'driver', header: 'Motorista', value: (r) => r.driver.name, primary: true },
      compact
        ? null
        : { key: 'car', header: 'Carro', value: (r) => carLine(r), card: 'below', optional: true },
      {
        key: 'charge',
        header: 'Cobrança',
        value: (r) => chargeMoment(r, this.today).main,
        card: 'none',
      },
      {
        key: 'amount',
        header: 'Valor',
        kind: 'money-cents',
        value: (r) => r.amountCents,
        end: true,
        nowrap: true,
        card: 'end',
      },
      { key: 'note', header: 'Nota', value: (r) => invoiceChip(r).label, card: 'line' },
    ];
    return all.filter((c) => c !== null);
  });
  protected readonly rowId = (r: RentalInvoiceItem): string => itemKey(r);
  protected readonly rowMenu = (): boolean => this.canManage();
  protected readonly actionsLabel = (r: RentalInvoiceItem): string =>
    `Ações da cobrança de ${shortName(r.driver.name)}`;
  protected readonly menuHeader = (r: RentalInvoiceItem): DataListMenuHeader => ({
    heading: shortName(r.driver.name),
    subtitle: carLine(r),
    photo: r.vehicle.photoUrl,
  });

  private readonly noteView = viewChild(InvoiceNote);
  private listing = Subscription.EMPTY;
  private undoCall = Subscription.EMPTY;
  private undoToast: number | null = null;

  constructor() {
    offerDockAction(
      'Baixar planilha',
      () => this.canExport(),
      () => this.exporting.set(true),
      'download',
    );
    // A chave saiu com a página aberta: a página sai junto.
    effect(() => {
      if (!this.enabled()) untracked(() => void this.router.navigate(['/dashboard']));
    });
    inject(DestroyRef).onDestroy(() => {
      this.listing.unsubscribe();
      this.undoCall.unsubscribe();
      this.dropUndoToast();
    });
  }

  ngOnInit(): void {
    const asked = askedMonth(this.url.text('mes'));
    if (asked.month) this.month.set(asked.month);
    this.monthNotice.set(asked.notice);
    this.query.set(this.url.text('busca'));
    this.tab.set(this.url.oneOf('aba', INVOICE_TABS.map((t) => t.value), ''));
    this.filters.set({
      paid: this.url.oneOf('cobranca', ['pagas', 'vencidas'], '' as never),
      driverId: this.url.text('motorista'),
      car: this.url.oneOf('carro', ['locadora', 'terceiros'], '' as never),
    });
    const chargeId = this.url.text('nota');
    if (chargeId) {
      this.note.set({ ref: { chargeId, scope: 'CHARGE' }, start: 'note', item: null });
      // Quem chega do aluguel não diz o mês: a própria nota responde qual é.
      if (!asked.month) return;
    }
    this.save();
    this.load();
  }

  private save(): void {
    const { paid, driverId, car } = this.filters();
    const note = this.note();
    this.url.save({
      mes: this.month() === defaultMonth(this.today) ? '' : this.month(),
      busca: addressableQuery(this.query()),
      aba: this.tab(),
      cobranca: paid,
      motorista: driverId,
      carro: car,
      nota: note?.start === 'note' && note.ref.scope === 'CHARGE' ? note.ref.chargeId : '',
    });
  }

  /** `soft`: troca as linhas sem voltar ao esqueleto (busca, filtro, depois de marcar). */
  protected load(soft = false): void {
    this.listing.unsubscribe();
    if (!soft) this.page.set(null);
    this.error.set(null);
    this.listing = this.api
      .month({ month: this.month(), q: this.query().trim(), ...filterQuery(this.filters()) })
      .subscribe({
        next: (page) => {
          this.page.set(page);
          this.refreshNote(page);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.page.set(null);
          this.error.set(
            parseApiError(err).fieldErrors['month'] ?? 'Suas cobranças continuam iguais.',
          );
        },
      });
  }

  private refreshNote(page: RentalInvoiceMonth): void {
    this.note.update((note) => {
      if (!note) return note;
      const key = itemKey(note.ref);
      const item = [...page.items, ...page.separate].find((row) => itemKey(row) === key);
      return item ? { ...note, item } : note;
    });
  }

  // ---------------------------------------------------------------- mês, busca e filtros
  protected step(delta: number): void {
    if (delta > 0 ? !this.canNext() : !this.canPrev()) return;
    this.note.set(null);
    this.show(shiftMonth(this.month(), delta));
  }

  private show(month: string): void {
    this.direction.set(month > this.month() ? 1 : month < this.month() ? -1 : 0);
    this.month.set(month);
    this.monthNotice.set(null);
    this.filtering.set(false);
    this.exporting.set(false);
    this.save();
    this.load();
  }

  protected onQuery(text: string): void {
    if (text.trim() === this.query().trim()) return;
    this.query.set(text);
    this.save();
    this.load(true);
  }

  protected onTab(tab: InvoiceTab): void {
    this.tab.set(tab);
    this.save();
  }

  protected applyFilters(filters: InvoiceFilters): void {
    this.filters.set(filters);
    this.save();
    this.load(true);
  }

  // ---------------------------------------------------------------- a nota
  protected open(item: RentalInvoiceItem, start: NoteStep = 'note'): void {
    const { chargeId, scope } = item;
    this.note.set({ ref: { chargeId, scope }, start, item });
    this.save();
  }

  protected openNext(next: RentalInvoiceNext): void {
    const ref: RentalInvoiceRef = { chargeId: next.chargeId, scope: 'CHARGE' };
    const item = this.page()?.items.find((row) => itemKey(row) === itemKey(ref)) ?? null;
    this.note.set({ ref, start: 'note', item });
    this.save();
  }

  /** A nota aberta por um link diz de que mês ela é. */
  protected onFound(item: RentalInvoiceItem): void {
    this.note.update((note) => (note ? { ...note, item: note.item ?? item } : note));
    const month = askedMonth(item.competence?.slice(0, 7) ?? '').month ?? this.month();
    if (month !== this.month() || !this.started()) this.show(month);
  }

  protected onLost(): void {
    this.note.set(null);
    this.afterNote();
  }

  protected onClosed(): void {
    this.note.set(null);
    this.afterNote();
  }

  private afterNote(): void {
    this.save();
    if (!this.started()) this.load();
  }

  private started(): boolean {
    return this.page() !== null || this.error() !== null || !this.listing.closed;
  }

  protected onChanged(change: { kind: NoteChange; result: RentalInvoiceMarkResult }): void {
    const note = this.note();
    if (!note) return;
    this.merge(note.ref, change.result);
    if (change.kind !== 'skipped') return;
    const separate = note.item ? isSeparate(note.item) : false;
    const month = this.month();
    this.dropUndoToast();
    this.undoToast = this.notify.push(
      'success',
      separate ? 'Marcada como não precisa' : 'Saiu de A emitir',
      UNDO_TOAST_MS,
      { label: 'Desfazer', run: () => month === this.month() && this.undo(note.ref, separate) },
    );
  }

  private merge(ref: RentalInvoiceRef, result: RentalInvoiceMarkResult): void {
    const page = this.page();
    if (!page || page.month !== result.month) return;
    const merged = mergeMark(page, ref, result);
    this.page.set(merged);
    this.refreshNote(merged);
    this.load(true);
  }

  // ---------------------------------------------------------------- desfazer
  /** Uma nota anotada pede confirmação; "não precisa" volta na hora. */
  protected askUndo(item: RentalInvoiceItem): void {
    if (item.status === 'ISSUED') this.undoing.set(item);
    else this.undo(item, isSeparate(item));
  }

  protected confirmUndo(): void {
    const item = this.undoing();
    if (item) this.undo(item, isSeparate(item));
  }

  protected cancelUndo(): void {
    if (!this.undoBusy()) this.undoing.set(null);
  }

  private undo(target: RentalInvoiceRef, separate: boolean): void {
    if (this.undoBusy()) return;
    const ref: RentalInvoiceRef = { chargeId: target.chargeId, scope: target.scope };
    this.undoBusy.set(true);
    this.undoCall = this.api.undo(ref).subscribe({
      next: (result) => {
        this.endUndo(ref);
        this.merge(ref, result);
        this.notify.success(separate ? 'Marca desfeita' : 'Voltou para A emitir');
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        const { code, status } = parseApiError(err);
        const busy = code === 'RENTAL_INVOICE_BUSY';
        if ((status === 409 && !busy) || status === 404) {
          this.endUndo(ref);
          this.notify.warning('Outra pessoa mudou esta cobrança agora. A lista foi atualizada.');
          this.load(true);
          return;
        }
        this.undoBusy.set(false);
        this.undoing.set(null);
        this.notify.error(
          busy
            ? 'Outra pessoa está marcando uma nota agora. Espere um pouco e tente de novo.'
            : 'Não foi possível desfazer agora. Tente de novo.',
        );
      },
    });
  }

  private endUndo(ref: RentalInvoiceRef): void {
    this.undoBusy.set(false);
    this.undoing.set(null);
    this.dropUndoToast();
    const note = this.note();
    if (note && itemKey(note.ref) === itemKey(ref)) this.noteView()?.close(true);
  }

  private dropUndoToast(): void {
    if (this.undoToast !== null) this.notify.dismiss(this.undoToast);
    this.undoToast = null;
  }

  // ---------------------------------------------------------------- linhas
  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): RentalInvoiceItem {
    return row as RentalInvoiceItem;
  }

  protected nameOf(r: RentalInvoiceItem, card: boolean): string {
    return card || this.tight() ? shortName(r.driver.name) : (r.driver.name ?? NO_DRIVER);
  }

  protected moment(r: RentalInvoiceItem): { main: string; detail: string | null } {
    const { main, detail } = chargeMoment(r, this.today);
    return { main, detail: this.beside() ? null : (chargeStateLine(r) ?? detail) };
  }

  /** Embaixo do nome, na linha do celular: a nota ou a data, e o que houve com a cobrança. */
  protected cardLine(r: RentalInvoiceItem): string {
    const said = markLine(r) ?? chargeMoment(r, this.today).main;
    // Sem carro, a linha de cima já diz que a cobrança foi excluída.
    const state = r.vehicle.name ? chargeStateLine(r) : null;
    return state ? `${said}. ${state}` : said;
  }

  protected fixOf(r: RentalInvoiceItem): { label: string; link: string } | null {
    if (r.mark) return null;
    const notice = missingNotice(r, r.missing);
    return notice?.link ? { label: notice.action, link: notice.link } : null;
  }

  protected readonly chip = invoiceChip;
  protected readonly markOf = markLine;
  protected readonly model = carModel;
  protected readonly car = carLine;
  protected readonly period = periodLine;
}
