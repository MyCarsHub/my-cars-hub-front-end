import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import type { DateRange } from '../../../components/date-range-picker/date-range-picker';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import type { DataListWords } from '../../../components/lists/data-list/data-list-state';
import { ListCreate } from '../../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../../components/lists/list-load';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import { ListSummary, ListToolbar } from '../../../components/lists/list-toolbar/list-toolbar';
import { ApiErrorService } from '../../../services/api-error.service';
import { AccessService } from '../../../services/access.service';
import { CompanyHistoryService } from '../../../services/company-history.service';
import { CompanyMembersService } from '../../../services/company-members.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import type { CompanyHistoryPage, HistoryType } from '../../../types/company-history.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { fullDate } from '../../../utils/fine-display';
import { MEMBERS_INVITE_PARAM, MEMBERS_ROUTE } from '../../../utils/owner-access-view';
import { canManageInvites } from '../members/members.model';
import { HistoryEntrySheet } from './history-entry-sheet';
import { HistoryFilters, SUPPORT, SYSTEM } from './history-filters';
import { HistoryRecords } from './history-records';
import { HistoryToolbar, type PersonOption } from './history-toolbar';
import {
  HISTORY_ROUTE,
  HISTORY_TABS,
  type HistoryRowView,
  historyKpis,
  historyRow,
} from './history-view';
import { PeopleTabs, readsHistory } from './people-tabs';

const PAGE_SIZE = 20;

/**
 * Atividade (`/configuracoes/membros/atividade`): who did what in the company, on the recipe of the
 * lists. Read only: nobody changes or erases an act here. The cards, the counts of the tabs and the
 * people of the filter come with each answer.
 */
@Component({
  selector: 'app-company-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    DefaultPageLayout,
    HistoryEntrySheet,
    HistoryRecords,
    HistoryToolbar,
    ListCreate,
    ListKpiCards,
    ListSummary,
    ListToolbar,
    PeopleTabs,
  ],
  templateUrl: './company-history.html',
})
export class CompanyHistory implements OnInit {
  private readonly service = inject(CompanyHistoryService);
  private readonly members = inject(CompanyMembersService).members;
  private readonly apiErrors = inject(ApiErrorService);

  private readonly router = inject(Router);

  protected readonly next = inject(UiNext).on;
  /** Who invites in the Pessoas tab invites from here. */
  protected readonly canInvite = canManageInvites(inject(SessionService).getCompanyRoleFromToken());
  protected readonly route = HISTORY_ROUTE;
  protected readonly noun = ['ação', 'ações'] as const;
  protected readonly filters = new HistoryFilters();
  private readonly toolbar = viewChild(HistoryToolbar);

  protected readonly data = signal<CompanyHistoryPage | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<DataListWords | null>(null);
  /** The server does not open the history to this session: there is nothing to try again. */
  protected readonly closed = signal(!readsHistory(inject(AccessService), inject(SessionService)));
  protected readonly open = signal<HistoryRowView | null>(null);

  protected readonly page = computed(() => this.data()?.page ?? 0);
  protected readonly total = computed(() => this.data()?.total ?? 0);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly rows = computed(() => {
    const today = todayInBusinessTz();
    return (this.data()?.content ?? []).map((entry, i) => historyRow(entry, i, today));
  });
  protected readonly cards = computed(() => historyKpis(this.data()?.summary ?? null));

  /** No tabs when there is nothing to divide: the empty and the failed page of the drawing. */
  protected readonly tabs = computed(() => {
    const summary = this.data()?.summary;
    if (this.error() !== null || summary?.total === 0) return null;
    const keys = new Map(HISTORY_TABS.map((tab) => [tab.value, tab.count]));
    return tabsWithCounts(HISTORY_TABS, (tab) => summary?.[keys.get(tab)!] ?? null, true);
  });

  /** Who acted in the period, plus whoever the address asks for and did nothing in it. */
  protected readonly people = computed<readonly PersonOption[]>(() => {
    const options = (this.data()?.people ?? []).map((person) => ({
      value: person.personId,
      label: formatPersonName(person.name),
    }));
    const chosen = this.filters.person();
    if (chosen && ![SUPPORT, SYSTEM].includes(chosen) && !options.some((o) => o.value === chosen)) {
      const name = this.members().find((member) => member.userId === chosen)?.name;
      options.push({ value: chosen, label: name ? formatPersonName(name) : 'Pessoa escolhida' });
    }
    return [
      ...options,
      { value: SUPPORT, label: 'Suporte MyCarsHub' },
      { value: SYSTEM, label: 'Automático' },
    ];
  });

  protected readonly emptyText = computed<DataListWords>(() => ({
    icon: 'trend',
    title: `Nenhuma ação ${this.filters.when()}`,
    text: 'Quando alguém der baixa, cadastrar ou mudar algo, aparece aqui com o nome da pessoa.',
  }));

  /** The history is not complete: what came before it began is not here. */
  protected readonly startsOn = computed(() => {
    const day = this.data()?.historyStartsOn;
    return day && !this.loading() ? `O histórico começa em ${fullDate(day)}.` : null;
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => this.filters.read(url),
    filters: () => this.filters.address(),
    // They come with the list.
    loadTotals: () => undefined,
    request: (page) => {
      this.loading.set(true);
      this.error.set(null);
      return this.service
        .list(this.filters.request(page, PAGE_SIZE))
        .pipe(tap((answer) => this.data.set(answer)));
    },
    answered: () => this.loading.set(false),
    failed: (error) => this.failed(error),
  });

  ngOnInit(): void {
    if (!this.closed()) this.list.start();
  }

  private failed(error: unknown): void {
    this.apiErrors.claim(error);
    this.data.set(null);
    this.loading.set(false);
    const status = error instanceof HttpErrorResponse ? error.status : null;
    if (status === 403) return this.closed.set(true);
    this.error.set({
      title: 'A atividade não abriu',
      text:
        status === 0
          ? 'A conexão caiu antes de terminar. Nada foi perdido.'
          : this.apiErrors.messageFor(error, 'Tente de novo em instantes. Nada foi perdido.'),
    });
  }

  /** The invite lives in the Pessoas tab, and its address opens it. */
  protected invite(): void {
    void this.router.navigate([MEMBERS_ROUTE], {
      queryParams: { [MEMBERS_INVITE_PARAM]: 'pessoa' },
    });
  }

  protected reload(page = 0): void {
    this.list.reload(page);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected onRange(range: DateRange): void {
    this.filters.range.set(range);
    this.reload();
  }

  protected onPerson(person: string): void {
    this.filters.person.set(person);
    this.reload();
  }

  protected onType(type: HistoryType | ''): void {
    this.filters.type.set(type);
    this.reload();
  }

  protected onQuery(text: string): void {
    if (this.filters.search(text)) this.reload();
  }

  protected clearFilters(): void {
    this.toolbar()?.clearSearch();
    this.filters.clear();
    this.reload();
  }
}
