import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PillTabs, type PillTabOption } from '../../../components/core/pill-tabs/pill-tabs';
import { StatusChip, type StatusChipTone } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { ListFilterSelect, ListToolbar } from '../../../components/lists/list-toolbar/list-toolbar';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { DateField, todayInSaoPaulo } from '../../../components/core/date-field/date-field';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { canCancelCharge, canReceiveCharge, canRetryCharge } from './charge-action-rules';
import { ApiErrorService } from '../../../services/api-error.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import {
  AdminChargeFilters,
  AdminChargeListItem,
  AdminChargeSort,
  AdminChargeTab,
  AdminChargesPage,
  AdminRetryableCharge,
  AdminRetryableCharges,
} from '../../../types/admin-charges.types';
import { ContactActions } from '../contact/contact-actions';
import { AdminChargesService } from './admin-charges.service';
import { ChargeActionMode, ChargeActionsSheet } from './charge-actions-sheet';
import { ChargeRetryBatchSheet } from './charge-retry-batch-sheet';
import {
  CHARGE_DUE_OPTIONS,
  CHARGE_SORT_OPTIONS,
  CHARGE_STATUS_OPTIONS,
  type ChargeDuePreset,
  defaultSortLabel,
  dueRange,
  monthBoundsIso,
} from './charge-list-filters';
import { formatBrl } from '../../../pipes/brl.pipe';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';

const STATUS_LABELS: Record<string, string> = {
  FAILED: 'Falhou',
  PAST_DUE: 'Atrasada',
  PENDING: 'Pendente',
  RENEGOTIATED: 'Renegociada', LOSS: 'Perda',
};

/** Situação = cor do chip (decisão D1): falha vermelho, atrasada âmbar, renegociada azul. */
const STATUS_TONES: Record<string, StatusChipTone> = {
  FAILED: 'red',
  PAST_DUE: 'amber',
  RENEGOTIATED: 'blue',
};

/** Rótulo de cada tipo, o mesmo da coluna Tipo; também são as opções do select "Tipo". */
const KIND_LABELS: Record<string, string> = {
  RENTAL_TOTAL: 'Aluguel (total)',
  RENTAL_PERIOD: 'Aluguel',
  CAUCAO: 'Caução',
  OVERDUE_FEE: 'Multa por atraso',
  ADJUSTMENT: 'Ajuste',
  AGREEMENT: 'Acordo',
};

/**
 * Cobranças (admin v2): cobranças que FALHARAM na emissão e as ATRASADAS, de
 * todas as empresas.
 *
 * <p>P1: ações sem impersonar, na folha {@link ChargeActionsSheet} — comparar
 * com o Asaas, recebida por fora (também FAILED, G13), tentar de novo (só FAILED no prazo),
 * corrigir nome do motorista e atualizar o cliente no Asaas.</p>
 *
 * <p>"Atrasado é nossa prova" (regra do dono): atrasada nunca é reemitida,
 * re-datada nem passada para falha — a tela nem oferece, e o backend recusa.</p>
 *
 * <p>Layout (padrão de lista do admin, 18/11/2026): `app-page-card "Lista"` + abas com contagem
 * + `app-list-toolbar` + `app-data-list` (cartões abaixo de 1024px, tabela a partir dele, kebab
 * por linha, sem linhas entre registros). Dinheiro pelo pipe `brl`.</p>
 *
 * <p>Lote (canvas Lote*, 02/12/2026): a barra filtra (empresa, Situação, Tipo, Empresa,
 * Vencimento) e ordena no servidor; o ⋮ do topo abre o modo seleção na aba Com falha — uma caixa
 * por linha, o ⋮ da linha some até Cancelar, vencida fica de fora ("vencida é prova") — e a
 * folha {@link ChargeRetryBatchSheet} tenta de novo uma de cada vez.</p>
 */
@Component({
  selector: 'app-admin-charges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    BrlPipe,
    DefaultPageLayout,
    PageCard,
    PillTabs,
    StatusChip,
    ListToolbar,
    DataList,
    DataListCell,
    DataListActions,
    DataListMenuItem,
    AlertBanner,
    RouterLink,
    ContactActions,
    ChargeActionsSheet,
    ChargeRetryBatchSheet,
    ActionsMenu,
    ListFilterSelect,
    DateField,
  ],
  templateUrl: './admin-charges.html',
})
export class AdminCharges implements OnInit {
  /** Lote 2A: as ações da linha seguem o papel (o servidor confere de novo). */
  protected readonly caps = inject(AdminCapabilitiesService);
  private readonly service = inject(AdminChargesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly impersonation = inject(ImpersonationService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tab = signal<AdminChargeTab>('FAILED');
  protected readonly includeInternal = signal(false);
  protected readonly page = signal(0);
  protected readonly data = signal<AdminChargesPage | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly opening = signal<string | null>(null);
  /** Cobrança com a folha de ações aberta, e em qual ação ela abre. */
  protected readonly sheetItem = signal<AdminChargeListItem | null>(null);
  protected readonly sheetMode = signal<ChargeActionMode>('menu');

  protected readonly items = computed(() => this.data()?.content ?? []);

  // ---------------------------------------------------------------- filtros e ordem
  protected readonly statusOptions = CHARGE_STATUS_OPTIONS;
  protected readonly kindOptions = Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }));
  protected readonly dueOptions = CHARGE_DUE_OPTIONS;
  protected readonly sortOptions = CHARGE_SORT_OPTIONS;

  /** Hoje em São Paulo, lido a cada carga: a página aberta depois da meia-noite vê o dia novo. */
  private today(): string {
    return todayInSaoPaulo();
  }
  protected readonly query = signal('');
  protected readonly statusFilter = signal('');
  protected readonly kindFilter = signal('');
  protected readonly companyFilter = signal('');
  protected readonly duePreset = signal<ChargeDuePreset>('');
  protected readonly dueFrom = signal('');
  protected readonly dueTo = signal('');
  /** `null` = o admin não escolheu: não vai `sort` e vale a ordem padrão da aba no servidor. */
  protected readonly sort = signal<AdminChargeSort | null>(null);
  /** O texto do "Ordenar" padrão: a ordem que o servidor aplica em cada aba. */
  protected readonly defaultSortLabel = computed(() => defaultSortLabel(this.tab()));

  /** Empresas do select (a selecionada fica, mesmo que a resposta nova não a traga). */
  protected readonly companyOptions = computed(() => {
    const options = this.data()?.companyOptions ?? [];
    const picked = this.companyFilter();
    if (!picked || options.some((o) => o.companyId === picked)) return options;
    return [...options, { companyId: picked, companyName: this.pickedCompanyName ?? picked }];
  });
  private pickedCompanyName: string | null = null;

  /** Os filtros de agora (função, não `computed`: "hoje" muda à meia-noite sem nenhum sinal mudar). */
  protected filters(): AdminChargeFilters {
    // De > Até (ou data pela metade) não vai ao servidor por nenhuma recarga: sem intervalo até corrigir.
    const range =
      this.duePreset() === 'CUSTOM' && !this.customRangeValid()
        ? { dueFrom: null, dueTo: null }
        : dueRange(this.duePreset(), this.today(), { from: this.dueFrom(), to: this.dueTo() });
    return {
      q: this.query().trim() || null,
      status: this.statusFilter() || null,
      kind: this.kindFilter() || null,
      companyId: this.companyFilter() || null,
      ...range,
    };
  }

  /** Algum filtro fora do padrão: mostra "Limpar filtros" (a ordem e as internas não contam). */
  protected readonly filtersActive = computed(
    () =>
      this.query().trim() !== '' ||
      this.statusFilter() !== '' ||
      this.kindFilter() !== '' ||
      this.companyFilter() !== '' ||
      this.duePreset() !== '',
  );

  // ---------------------------------------------------------------- seleção em lote
  /** Mesma permissão do "Tentar de novo" de uma cobrança. */
  protected readonly canBatch = computed(() => this.caps.can('cobranca.agir'));
  protected readonly selecting = signal(false);
  /**
   * Escolhidas, por id. Sobrevivem à troca de página e de Ordenar; qualquer filtro (busca,
   * Situação, Tipo, Empresa, Vencimento, internas) e a aba LIMPAM a seleção: o lote nunca roda
   * o que a lista de agora não mostra.
   */
  protected readonly picked = signal<ReadonlyMap<string, AdminRetryableCharge>>(new Map());
  /** As que podem tentar de novo com os filtros de agora, em todas as páginas. */
  protected readonly retryable = signal<AdminRetryableCharges | null>(null);
  protected readonly retryableError = signal<string | null>(null);
  /** A folha de andamento, com a ordem em que roda. */
  protected readonly batch = signal<readonly AdminRetryableCharge[] | null>(null);

  protected readonly emptyText = computed(() => {
    if (this.tab() === 'OVERDUE') {
      return this.filtersActive() ? 'Nenhuma cobrança atrasada com esses filtros.' : 'Nenhuma cobrança atrasada.';
    }
    return this.filtersActive() ? 'Nenhuma cobrança com falha com esses filtros.' : 'Nenhuma cobrança com falha.';
  });

  protected readonly pickedCount = computed(() => this.picked().size);
  protected readonly pickedTotalCents = computed(() =>
    [...this.picked().values()].reduce((sum, c) => sum + c.amountCents, 0),
  );
  protected readonly barText = computed(() => {
    const n = this.pickedCount();
    return `${n} ${n === 1 ? 'selecionada' : 'selecionadas'} · ${formatBrl(this.pickedTotalCents())}`;
  });

  protected readonly selectableCount = computed(() => this.retryable()?.items.length ?? 0);
  protected readonly allPicked = computed(() => {
    const items = this.retryable()?.items ?? [];
    const picked = this.picked();
    return items.length > 0 && items.every((c) => picked.has(c.chargeId));
  });

  /** Abaixo de "Selecionar todas": quantas ficam de fora, e o teto do servidor quando há. */
  protected readonly selectAllNote = computed(() => {
    const err = this.retryableError();
    if (err) return err;
    const r = this.retryable();
    if (!r) return '';
    const parts: string[] = [];
    if (r.total > r.items.length) {
      parts.push(`Marca as primeiras ${r.items.length} de ${r.total}; rode o lote de novo para as outras.`);
    }
    // O servidor exclui vencidas, ajustes e outros casos; a conta não diz qual, então não nomeia causa.
    const blocked = Math.max(0, (this.data()?.total ?? 0) - r.total);
    parts.push(
      blocked === 0
        ? 'Todas da lista podem tentar de novo.'
        : blocked === 1
          ? '1 não pode ser tentada de novo.'
          : `${blocked} não podem ser tentadas de novo.`,
    );
    return parts.join(' ');
  });

  /** Abas com a contagem do servidor (sem número enquanto a primeira resposta não chega). */
  protected readonly tabOptions = computed<PillTabOption<AdminChargeTab>[]>(() => {
    const d = this.data();
    return [
      { value: 'FAILED', label: 'Com falha', count: d?.failedCount, testId: 'tab-failed' },
      { value: 'OVERDUE', label: 'Atrasadas', count: d?.overdueCount, testId: 'tab-overdue' },
    ];
  });

  /**
   * Uma config para a tabela e para o cartão. Células com conteúdo próprio (link da empresa,
   * contato, vencimento relativo) vêm dos `dataListCell` do template; `value` alimenta o CSV.
   */
  protected readonly columns: readonly DataListColumn<AdminChargeListItem>[] = [
    { key: 'company', header: 'Empresa · motorista', primary: true, value: (c) => c.companyName },
    { key: 'kind', header: 'Tipo', optional: true, value: (c) => this.kindLabel(c.kind) },
    { key: 'amount', header: 'Valor', kind: 'money-cents', end: true, value: (c) => c.amountCents },
    { key: 'due', header: 'Vencimento', value: (c) => this.dueDate(c.dueDate) },
    {
      key: 'status',
      header: 'Situação',
      kind: 'status',
      value: (c) => this.statusLabel(c.status),
      tone: (c) => STATUS_TONES[c.status] ?? 'neutral',
    },
  ];

  protected readonly rowId = (c: AdminChargeListItem): string => c.chargeId;
  /** Each kebab is named after its row, so a screen reader can tell them apart. */
  protected readonly kebabLabel = (c: AdminChargeListItem): string =>
    `Ações da cobrança de ${c.driverName ?? c.companyName}`;

  /**
   * O kebab é da lista inteira (`app-data-list`): some quando NENHUMA linha tem ação para o papel
   * (perfil Leitura). Uma linha sem ação, numa lista em que outras têm, mostra o item desabilitado.
   */
  /**
   * A row with nothing to do draws no kebab (instead of a menu holding a disabled "nenhuma ação");
   * when no row has one (the read-only profile) the actions column goes away entirely.
   */
  protected readonly rowHasActions = (item: AdminChargeListItem): boolean => this.hasAnyAction(item);
  /** No modo seleção o ⋮ da linha some até Cancelar (canvas LoteSelecao). */
  protected readonly anyRowAction = computed(
    () => !this.selecting() && this.items().some((i) => this.hasAnyAction(i)),
  );
  protected readonly totalPages = computed(() => {
    const d = this.data();
    return d ? Math.max(1, Math.ceil(d.total / d.size)) : 1;
  });

  ngOnInit(): void {
    this.caps.ensureLoaded().subscribe();
    this.load();
  }

  protected selectTab(tab: AdminChargeTab): void {
    if (this.tab() === tab) return;
    this.cancelSelection();
    this.tab.set(tab);
    this.page.set(0);
    this.load();
  }

  protected toggleInternal(event: Event): void {
    this.includeInternal.set((event.target as HTMLInputElement).checked);
    this.applyFilters();
  }

  protected setQuery(text: string): void {
    if (text.trim() === this.query().trim()) {
      this.query.set(text);
      return;
    }
    this.query.set(text);
    this.applyFilters();
  }

  protected setStatus(value: string): void {
    this.statusFilter.set(value);
    this.applyFilters();
  }

  protected setKind(value: string): void {
    this.kindFilter.set(value);
    this.applyFilters();
  }

  protected setCompany(value: string): void {
    this.pickedCompanyName = this.companyOptions().find((o) => o.companyId === value)?.companyName ?? null;
    this.companyFilter.set(value);
    this.applyFilters();
  }

  /** "Escolher datas" abre De / Até já com este mês. */
  protected setDuePreset(value: string): void {
    const preset = value as ChargeDuePreset;
    if (preset === 'CUSTOM' && !this.dueFrom() && !this.dueTo()) {
      const month = monthBoundsIso(this.today());
      this.dueFrom.set(month.from);
      this.dueTo.set(month.to);
    }
    this.duePreset.set(preset);
    this.applyFilters();
  }

  protected setDueFrom(value: string): void {
    this.dueFrom.set(value);
    if (this.customRangeValid()) this.applyFilters();
  }

  protected setDueTo(value: string): void {
    this.dueTo.set(value);
    if (this.customRangeValid()) this.applyFilters();
  }

  /** Datas completas (ou vazias) e De ≤ Até; senão espera o admin terminar de digitar. */
  protected customRangeValid(): boolean {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const from = this.dueFrom();
    const to = this.dueTo();
    if (from && !iso.test(from)) return false;
    if (to && !iso.test(to)) return false;
    return !from || !to || from <= to;
  }

  /** Ordenar não é filtro: mantém a seleção; no modo seleção, o teto do servidor segue a ordem nova. */
  protected setSort(value: string): void {
    this.sort.set((value || null) as AdminChargeSort | null);
    this.page.set(0);
    if (this.selecting()) this.retryable.set(null);
    this.load();
    if (this.selecting()) this.loadRetryable();
  }

  protected clearFilters(): void {
    this.query.set('');
    this.statusFilter.set('');
    this.kindFilter.set('');
    this.companyFilter.set('');
    this.duePreset.set('');
    this.dueFrom.set('');
    this.dueTo.set('');
    this.applyFilters();
  }

  /** Filtro mudou: volta à primeira página; no modo seleção, limpa a escolha e recalcula quem pode. */
  private applyFilters(): void {
    this.page.set(0);
    if (this.selecting()) {
      // Nem a escolha nem o "Selecionar todas" do filtro anterior valem enquanto o novo carrega.
      this.picked.set(new Map());
      this.retryable.set(null);
    }
    this.load();
    if (this.selecting()) this.loadRetryable();
  }

  // ---------------------------------------------------------------- lote

  protected startSelection(): void {
    if (this.tab() !== 'FAILED' || !this.canBatch()) return;
    this.picked.set(new Map());
    this.selecting.set(true);
    this.loadRetryable();
  }

  protected cancelSelection(): void {
    this.retryableSub?.unsubscribe();
    this.selecting.set(false);
    this.picked.set(new Map());
    this.retryable.set(null);
    this.retryableError.set(null);
  }

  protected isPicked(item: AdminChargeListItem): boolean {
    return this.picked().has(item.chargeId);
  }

  protected togglePick(item: AdminChargeListItem): void {
    if (this.loading() || !this.canPick(item)) return;
    const next = new Map(this.picked());
    if (next.has(item.chargeId)) {
      next.delete(item.chargeId);
    } else {
      next.set(item.chargeId, {
        chargeId: item.chargeId,
        companyName: item.companyName,
        driverName: item.driverName,
        kind: item.kind,
        amountCents: item.amountCents,
        dueDate: item.dueDate,
      });
    }
    this.picked.set(next);
  }

  /** "Selecionar todas que podem": exatamente as que o filtro de agora deixa, em todas as páginas. */
  protected toggleAll(): void {
    if (this.loading()) return;
    if (this.allPicked()) {
      this.picked.set(new Map());
      return;
    }
    const items = this.retryable()?.items ?? [];
    this.picked.set(new Map(items.map((c) => [c.chargeId, c])));
  }

  /** Por que a caixa desta linha está apagada. */
  protected blockedLabel(item: AdminChargeListItem): string {
    if (item.kind === 'ADJUSTMENT') return 'Ajuste: fica de fora do lote';
    if (item.dueDate !== null && item.daysOverdue > 0) return 'Venceu: fica de fora do lote';
    return 'Não pode ser tentada de novo: fica de fora do lote';
  }

  protected pickLabel(item: AdminChargeListItem): string {
    return `Selecionar ${item.companyName}, ${this.dueDate(item.dueDate)}, ${formatBrl(item.amountCents)}`;
  }

  /**
   * A regra local (FAILED, no prazo, não ajuste) e, quando o servidor devolveu a lista INTEIRA das
   * que podem (sem teto), também estar nela: o que o servidor recusa por outro motivo fica apagado.
   */
  protected canPick(item: AdminChargeListItem): boolean {
    if (!canRetryCharge(item)) return false;
    const ids = this.retryableIds();
    return ids === null || ids.has(item.chargeId);
  }

  /** Ids que podem, quando a resposta está completa; `null` = não sabemos (carregando, erro ou teto). */
  private readonly retryableIds = computed<ReadonlySet<string> | null>(() => {
    const r = this.retryable();
    if (!r || r.total > r.items.length) return null;
    return new Set(r.items.map((c) => c.chargeId));
  });

  /** Roda pela ordem de vencimento (o mais próximo primeiro). */
  protected runBatch(): void {
    const list = [...this.picked().values()].sort(
      (a, b) =>
        (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
        a.companyName.localeCompare(b.companyName, 'pt-BR'),
    );
    if (list.length === 0 || this.loading()) return;
    this.batch.set(list);
  }

  /** O lote terminou (ou parou): a lista por trás recarrega. */
  protected onBatchFinished(): void {
    this.load();
  }

  protected onBatchClosed(): void {
    this.batch.set(null);
    this.cancelSelection();
  }

  private loadRetryable(): void {
    this.retryableError.set(null);
    this.retryableSub?.unsubscribe();
    this.retryableSub = this.service
      .retryable(this.filters(), this.includeInternal(), this.sort())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.retryable.set(res),
        error: (err: HttpErrorResponse) => {
          this.retryable.set(null);
          this.retryableError.set(
            this.apiErrors.messageFor(err, 'Não foi possível saber quais podem tentar de novo.'),
          );
        },
      });
  }

  protected goTo(page: number): void {
    this.page.set(page);
    this.load();
  }

  /** A resposta de um filtro antigo nunca sobrescreve a do filtro novo. */
  private listSub: Subscription | null = null;
  private retryableSub: Subscription | null = null;

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.listSub?.unsubscribe();
    this.listSub = this.service
      .list({
        tab: this.tab(),
        includeInternal: this.includeInternal(),
        page: this.page(),
        sort: this.sort(),
        ...this.filters(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar as cobranças.'));
        },
      });
  }

  /** Abre a sessão SOMENTE LEITURA da empresa já no aluguel (auditada como "ver como empresa"). */
  protected openRental(item: AdminChargeListItem): void {
    if (this.opening()) return;
    this.opening.set(item.chargeId);
    this.impersonation.start(item.companyId).subscribe({
      next: (session) => {
        this.opening.set(null);
        this.notify.info(`Você está vendo ${session.companyName} em modo somente leitura.`);
        void this.router.navigate(['/alugueis', item.rentalId]);
      },
      error: (err: HttpErrorResponse) => {
        this.opening.set(null);
        this.notify.error(this.apiErrors.messageFor(err, 'Não foi possível abrir o aluguel.'));
      },
    });
  }

  protected canReceive(item: AdminChargeListItem): boolean {
    return canReceiveCharge(item);
  }

  protected canRetry(item: AdminChargeListItem): boolean {
    return canRetryCharge(item);
  }

  /** FEAT-0553: "Cancelar cobrança" só para o Dono (cobranca.cancelar) e cobrança em aberto; falha fechada. */
  protected canCancel(item: AdminChargeListItem): boolean {
    return this.caps.can('cobranca.cancelar') && canCancelCharge(item);
  }

  /** O papel tem pelo menos uma ação nesta cobrança (senão a linha fica sem kebab). */
  protected hasAnyAction(item: AdminChargeListItem): boolean {
    return (
      this.canCancel(item) ||
      this.caps.can('asaas.comparar') ||
      this.caps.can('ver_como') ||
      (this.caps.can('cobranca.agir') && (canReceiveCharge(item) || canRetryCharge(item) || item.driverId !== null))
    );
  }

  protected openActions(item: AdminChargeListItem, mode: ChargeActionMode = 'menu'): void {
    this.sheetMode.set(mode);
    this.sheetItem.set(item);
  }

  /** "Ver aluguel" agora mora em "Mais ações": fecha a folha e abre a sessão somente leitura. */
  protected viewRentalFromSheet(item: AdminChargeListItem): void {
    this.sheetItem.set(null);
    this.openRental(item);
  }

  protected closeActions(): void {
    this.sheetItem.set(null);
  }

  /** Algo mudou (recebida por fora, gerada de novo, nome): recarrega a lista por trás da folha. */
  protected onActionChanged(): void {
    this.load();
  }

  protected statusLabel(status: string): string {
    return STATUS_LABELS[status] ?? status;
  }

  protected kindLabel(kind: string): string {
    return KIND_LABELS[kind] ?? kind;
  }

  protected dueDate(iso: string | null): string {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  protected overdueLabel(item: AdminChargeListItem): string {
    const n = item.daysOverdue;
    if (n === 0) return 'vence hoje';
    if (n > 0) return n === 1 ? 'há 1 dia' : `há ${n} dias`;
    const ahead = -n;
    return ahead === 1 ? 'vence amanhã' : `vence em ${ahead} dias`;
  }

}
