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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { Button } from '../../components/core/button/button';
import { DockStore, offerDockAction } from '../../components/core/dock/dock.store';
import { Icon } from '../../components/core/icon/icon';
import { FilterChipGroup } from '../../components/filter-chip-group/filter-chip-group';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListPeriod, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { ListUrl } from '../../components/lists/list-url';
import { PeriodStepper } from '../../components/owner-payouts/period-stepper';
import { parseApiError, refusalMessage } from '../../services/api-error';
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
  NOT_IN_INVOICES,
  NO_INVOICE_FILTERS,
  addressableQuery,
  askedMonth,
  changedNotice,
  defaultMonth,
  emptyTabCopy,
  filterQuery,
  filtersOn,
  hasNextMonth,
  inInvoiceTab,
  invoiceKpis,
  invoicesFooter,
  LEFT_THE_LIST,
  isChargeId,
  itemKey,
  matchesSearch,
  mergeMark,
  monthWord,
  resolvedLine,
  withoutDueDateLine,
} from '../../utils/rental-invoices-view';
import { mediaQuerySignal } from '../../utils/viewport';
import { InvoiceExport } from './invoice-export';
import { InvoiceFilterSheet } from './invoice-filters';
import { InvoiceGreenCard } from './invoice-green-card';
import { InvoiceList } from './invoice-list';
import { InvoiceNote, type NoteStep } from './invoice-note';
import { InvoiceSeparate } from './invoice-separate';
import { InvoiceState } from './invoice-state';
import { InvoiceUndo } from './invoice-undo';
import { InvoiceWrites, type WriteAnswer } from './invoice-writes';

/** A nota aberta. `item` é a última versão conhecida da linha, sem CPF nem endereço. */
interface OpenNote {
  readonly ref: RentalInvoiceRef;
  readonly start: NoteStep;
  readonly item: RentalInvoiceItem | null;
  /** O número desta abertura: tocar a mesma linha de novo é outra. */
  readonly opening: number;
  /** O que mudou nesta cobrança. Com ele, a lista já foi lida de novo por causa dela. */
  readonly warning: string | null;
}

/** Abaixo disto a lista ao lado da nota não teria largura para as colunas. */
const BESIDE = '(min-width: 90rem)';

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
    DefaultPageLayout,
    FilterChipGroup,
    Icon,
    InvoiceExport,
    InvoiceFilterSheet,
    InvoiceGreenCard,
    InvoiceList,
    InvoiceNote,
    InvoiceSeparate,
    InvoiceState,
    InvoiceUndo,
    ListKpiCards,
    ListPeriod,
    ListToolbar,
    PeriodStepper,
  ],
  templateUrl: './rental-invoices.html',
})
export class RentalInvoices implements OnInit {
  private readonly api = inject(RentalInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly writes = inject(InvoiceWrites);
  private readonly router = inject(Router);
  private readonly url = new ListUrl();
  protected readonly dock = inject(DockStore);
  private readonly enabled = injectRentalInvoicesEnabled();
  private readonly wide = mediaQuerySignal(BESIDE);

  private readonly today = todayInBusinessTz();
  protected readonly emissorUrl = EMISSOR_NACIONAL_URL;

  protected readonly month = signal(defaultMonth(this.today));
  protected readonly direction = signal(0);
  protected readonly query = signal('');
  protected readonly tab = signal<InvoiceTab>('');
  protected readonly filters = signal<InvoiceFilters>(NO_INVOICE_FILTERS);
  protected readonly page = signal<RentalInvoiceMonth | null>(null);
  protected readonly error = signal<string | null>(null);
  /** O servidor não deixa ver as notas: o motivo, no lugar da tela. */
  protected readonly denied = signal<string | null>(null);
  /** A lista na tela é a de antes: a última recarga falhou. */
  protected readonly reloadFailed = signal(false);
  protected readonly monthNotice = signal<string | null>(null);

  protected readonly note = signal<OpenNote | null>(null);
  protected readonly filtering = signal(false);
  protected readonly exporting = signal(false);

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
  /** O mês vem inteiro: a busca filtra aqui, e nem ela nem as abas pedem nada ao servidor. */
  protected readonly matched = computed(() =>
    (this.page()?.items ?? []).filter((item) => matchesSearch(item, this.query())),
  );
  protected readonly rows = computed(() =>
    this.matched().filter((item) => inInvoiceTab(item, this.tab())),
  );
  protected readonly tabs = computed(() => {
    const matched = this.page() && this.matched();
    const count = (tab: InvoiceTab): number | null =>
      matched && matched.filter((item) => inInvoiceTab(item, tab)).length;
    return tabsWithCounts(INVOICE_TABS, count, true);
  });
  /** O que ocupa o lugar da lista. */
  protected readonly view = computed<
    'loading' | 'denied' | 'error' | 'empty' | 'no-match' | 'list'
  >(() => {
    if (this.denied() !== null) return 'denied';
    if (this.error() !== null) return 'error';
    const page = this.page();
    if (!page) return 'loading';
    if (page.summary.total === 0) return 'empty';
    return this.matched().length === 0 && this.searching() ? 'no-match' : 'list';
  });
  protected readonly loading = computed(() => this.view() === 'loading');
  protected readonly separate = computed(() => {
    const shown = this.view() === 'empty' || (this.view() === 'list' && this.tab() === '');
    return shown && !this.searching() ? (this.page()?.separate ?? []) : [];
  });
  protected readonly canExport = computed(
    () => this.view() === 'list' || (this.view() === 'empty' && this.separate().length > 0),
  );
  protected readonly beside = computed(() => this.wide() && this.note() !== null);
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
  protected readonly footer = computed(() => invoicesFooter(this.rows(), this.tab(), this.month()));
  protected readonly undated = computed(() => withoutDueDateLine(this.page()?.withoutDueDate ?? 0));
  protected readonly selectedKey = computed(() => {
    const note = this.note();
    return note && this.beside() ? itemKey(note.ref) : null;
  });

  private readonly noteView = viewChild(InvoiceNote);
  private readonly undoer = viewChild.required(InvoiceUndo);
  private listing = Subscription.EMPTY;
  /** Os filtros da lista que está na tela, e os que ela não conseguiu carregar. */
  private loadedFilters = NO_INVOICE_FILTERS;
  private wantedFilters: InvoiceFilters | null = null;
  /** Veio notícia da cobrança aberta com uma marca dela a caminho: a resposta é que diz o que vale. */
  private unchecked = false;

  constructor() {
    offerDockAction(
      'Baixar planilha',
      () => this.canExport(),
      () => this.exporting.set(true),
      'download',
    );
    // A chave saiu com a página aberta: a página sai junto. Na troca de empresa ela já está saindo.
    effect(() => {
      if (this.enabled()) return;
      untracked(() => {
        if (!this.url.leaving()) void this.router.navigate(['/dashboard']);
      });
    });
    let seen = this.writes.epoch();
    effect(() => {
      const now = this.writes.epoch();
      if (now === seen) return;
      seen = now;
      untracked(() => this.changeCompany());
    });
    this.writes.answers.pipe(takeUntilDestroyed()).subscribe((answer) => this.onAnswer(answer));
    inject(DestroyRef).onDestroy(() => this.listing.unsubscribe());
  }

  ngOnInit(): void {
    const asked = askedMonth(this.url.text('mes'));
    if (asked.month) this.month.set(asked.month);
    this.monthNotice.set(asked.notice);
    this.query.set(addressableQuery(this.url.text('busca')));
    this.tab.set(
      this.url.oneOf(
        'aba',
        INVOICE_TABS.map((t) => t.value),
        '',
      ),
    );
    this.filters.set({
      paid: this.url.oneOf('cobranca', ['pagas', 'vencidas'], '' as never),
      driverId: this.url.text('motorista'),
      car: this.url.oneOf('carro', ['locadora', 'terceiros'], '' as never),
    });
    const chargeId = this.url.text('nota');
    const linked = isChargeId(chargeId);
    if (linked) this.show({ chargeId, scope: 'CHARGE' }, 'note', null);
    else if (chargeId) this.notify.warning(NOT_IN_INVOICES);
    this.save();
    // Quem chega do aluguel não diz o mês: a própria nota responde qual é.
    if (!linked || asked.month) this.load();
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

  /** `soft`: troca as linhas sem voltar ao esqueleto (filtro, depois de marcar). */
  protected load(soft = false): void {
    this.listing.unsubscribe();
    this.unchecked = false;
    if (!soft) {
      this.page.set(null);
      this.reloadFailed.set(false);
    }
    this.wantedFilters = null;
    this.error.set(null);
    const filters = this.filters();
    this.listing = this.api.month({ month: this.month(), ...filterQuery(filters) }).subscribe({
      next: (page) => {
        const before = this.page();
        this.loadedFilters = filters;
        this.reloadFailed.set(false);
        this.page.set(page);
        this.refreshNote(page, before !== null);
      },
      error: (err: unknown) => this.onLoadFailed(err),
    });
  }

  private onLoadFailed(err: unknown): void {
    this.apiErrors.claim(err);
    const refusal = refusalMessage(err);
    if (refusal) {
      this.clear();
      this.denied.set(refusal);
    } else if (this.page()) {
      // A lista de antes fica, com os filtros dela: os pedidos esperam por "Tentar de novo".
      if (this.filters() !== this.loadedFilters) this.wantedFilters = this.filters();
      this.filters.set(this.loadedFilters);
      this.reloadFailed.set(true);
      this.save();
    } else {
      this.error.set(parseApiError(err).fieldErrors['month'] ?? 'Suas cobranças continuam iguais.');
    }
  }

  protected retry(): void {
    this.applyFilters(this.wantedFilters ?? this.filters());
  }

  /** Nada do que esta tela sabia continua nela: a lista, a nota, a planilha e os avisos. */
  private clear(): void {
    this.listing.unsubscribe();
    this.note.set(null);
    this.page.set(null);
    this.error.set(null);
    this.denied.set(null);
    this.reloadFailed.set(false);
    this.filtering.set(false);
    this.exporting.set(false);
    this.undoer().forget();
  }

  private changeCompany(): void {
    this.clear();
    this.query.set('');
    this.tab.set('');
    this.filters.set(NO_INVOICE_FILTERS);
    this.save();
    if (this.enabled()) this.load();
  }

  /** A linha da nota aberta veio de novo. Se ela mudou, os dados lidos antes não valem mais. */
  private refreshNote(page: RentalInvoiceMonth, reloaded: boolean): void {
    const note = this.note();
    if (!note) return;
    const key = itemKey(note.ref);
    const now = [...page.items, ...page.separate].find((row) => itemKey(row) === key);
    if (this.writes.isBusy(note.ref)) {
      this.unchecked = true;
      return;
    }
    if (!now) {
      if (!reloaded) return;
      this.note.set({ ...note, warning: note.warning ?? LEFT_THE_LIST });
      this.noteView()?.recheck(LEFT_THE_LIST);
      return;
    }
    const done = this.noteView()?.step() === 'done';
    const warning = note.item && !done ? changedNotice(note.item, now) : null;
    if (warning) this.show(note.ref, 'note', now, warning);
    else this.note.set({ ...note, item: now });
  }

  // ---------------------------------------------------------------- mês, busca e filtros
  protected step(delta: number): void {
    if (delta > 0 ? !this.canNext() : !this.canPrev()) return;
    this.note.set(null);
    this.showMonth(shiftMonth(this.month(), delta));
  }

  private showMonth(month: string): void {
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
    this.show(item, start, item);
    this.save();
  }

  protected openNext(next: RentalInvoiceNext): void {
    const ref: RentalInvoiceRef = { chargeId: next.chargeId, scope: 'CHARGE' };
    this.show(ref, 'note', this.page()?.items.find((r) => itemKey(r) === itemKey(ref)) ?? null);
    this.save();
  }

  private show(
    { chargeId, scope }: RentalInvoiceRef,
    start: NoteStep,
    item: RentalInvoiceItem | null,
    warning: string | null = null,
  ): void {
    const opening = this.writes.nextOpening();
    this.note.set({ ref: { chargeId, scope }, start, item, opening, warning });
  }

  /**
   * Os dados da nota trazem a linha mais nova. Aberta por um link, ela diz de que mês é; diferente
   * da que está na lista, vale a dela.
   */
  protected onFound(found: RentalInvoiceItem): void {
    const note = this.note();
    if (!note) return;
    const seen = note.item;
    if (seen && this.writes.isBusy(note.ref)) {
      this.unchecked = true;
      return;
    }
    const vehicle = {
      ...found.vehicle,
      photoUrl: found.vehicle.photoUrl ?? seen?.vehicle.photoUrl,
    };
    const warning = seen && changedNotice(seen, found);
    this.note.set({ ...note, item: { ...found, vehicle }, warning: warning ?? note.warning });
    const month = askedMonth(found.competence?.slice(0, 7) ?? '').month ?? this.month();
    if (!this.started() || (!seen && month !== this.month())) {
      this.showMonth(month);
      return;
    }
    if (!warning) return;
    this.noteView()?.warn(warning);
    // Com aviso, esta abertura já veio da lista nova: relê-la de novo seria um vai e volta sem fim.
    if (note.warning === null) this.load(true);
  }

  protected onClosed(): void {
    this.note.set(null);
    this.save();
    if (!this.started()) this.load();
  }

  private started(): boolean {
    return this.view() !== 'loading' || !this.listing.closed;
  }

  // ---------------------------------------------------------------- marcar e desfazer
  protected askUndo(item: RentalInvoiceItem): void {
    this.undoer().ask(item);
  }

  /** A resposta vale para a cobrança e o mês dela, esteja a nota dela na tela ou não. */
  private onAnswer(answer: WriteAnswer): void {
    const { write, result, problem } = answer;
    const note = this.note();
    const same = !!note && itemKey(note.ref) === itemKey(write.ref);
    const undone = write.kind === 'undone';
    if (result) this.merge(write.ref, result);
    else if (this.unchecked || ['changed', 'gone', 'denied'].includes(problem?.kind ?? '')) {
      this.load(true);
    }

    if (undone) {
      if (same && (result || problem?.kind === 'changed')) this.noteView()?.close(true);
    } else if (result && write.kind === 'skipped') {
      this.undoer().offer(answer);
    } else if (note?.opening !== write.opening) {
      this.writes.tell(answer, this.month());
    }
    // A mesma cobrança, aberta outra vez enquanto a marca ia: mostra como ela ficou. Se `merge` já
    // a reabriu com um aviso, o aviso fica.
    const reopened = this.note()?.opening !== note?.opening;
    if (same && result?.item && !undone && !reopened && note.opening !== write.opening) {
      this.show(write.ref, 'note', result.item);
    }
  }

  private merge(ref: RentalInvoiceRef, result: RentalInvoiceMarkResult): void {
    const { item } = result;
    const note = this.note();
    if (item && note && itemKey(note.ref) === itemKey(ref)) {
      // A marca é a diferença esperada (com ela, `missing` vem vazio). O resto diferente quer dizer
      // que os dados lidos, com CPF e endereço, podem ser de outro motorista.
      const seen = note.item && { ...note.item, mark: item.mark, missing: item.missing };
      const warning = seen && changedNotice(seen, item);
      if (warning) this.show(ref, 'note', item, warning);
      else this.note.set({ ...note, item });
    }
    if (result.month !== this.month()) return;
    this.page.update((page) => page && mergeMark(page, ref, result));
    this.load(true);
  }
}
