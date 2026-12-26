import { UiNext } from '../../services/ui-next.service';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { FilterChipGroup, FilterChipOption } from '../../components/filter-chip-group/filter-chip-group';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { SegmentedTabs, SegmentedTabsOption } from '../../components/core/segmented-tabs/segmented-tabs';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { NoteDetailSheet, NoteTracker } from '../../components/notes/note-detail-sheet';
import { NoteFormSheet } from '../../components/notes/note-form-sheet';
import { NoteListState } from '../../components/notes/note-list-state';
import { NoteBoard, NoteBoardAction, NoteBoardMove } from '../../components/notes/note-board';
import { NoteActions } from '../../components/notes/note-actions';
import { NoteLoadGate } from '../../components/notes/note-load-gate';
import { planStep } from '../../components/notes/note-move';
import { NoteResolveSheet, NoteResolved } from '../../components/notes/note-resolve-sheet';
import { PopupMotion } from '../../components/core/popup-motion/popup-motion';
import { NoteUndoToast } from '../../components/notes/note-undo-toast';
import { NotesCalendar, monthTotals } from '../../components/notes/notes-calendar';
import { NotesCounters } from '../../components/notes/notes-counters';
import { NotesWeekStrip, weekMonths } from '../../components/notes/notes-week-strip';
import { PageCard } from '../../components/core/page-card/page-card';
import { NotesToday } from '../../components/notes/notes-today';
import { NotesMonthCounts } from '../../components/notes/notes-month-counts';
import { countKinds } from '../../components/notes/note-month';
import { ApiErrorService } from '../../services/api-error.service';
import { NoteLinksService } from '../../services/note-links.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { recordRights } from '../../services/record-rights';
import {
  NOTE_LINK_LABEL,
  NOTE_PAGE_MAX,
  NOTE_SEARCH_MAX,
  NoteCalendarDay,
  NoteDto,
  NoteFilters,
  NoteKind,
  NoteLinkType,
  NoteStatus,
} from '../../types/note.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { addDays, isDay } from '../../components/calendar-field/calendar-math';
import { DockActionOffer } from '../../components/core/dock/dock.store';

export type StatusFilter = 'ALL' | NoteStatus;
export type KindFilter = 'ALL' | NoteKind;

const LINK_TYPES: readonly NoteLinkType[] = ['VEHICLE', 'RENTAL', 'INSPECTION', 'DRIVER', 'OWNER'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const SEARCH_DEBOUNCE_MS = 250;
const PLURAL: Record<NoteKind, string> = { TASK: 'Tarefas', NOTE: 'Anotações', COMPLAINT: 'Reclamações' };
const DAY_PAGE = 50;

/** "Hoje, 16 de dezembro" / "Amanhã, 17 de dezembro" / "Sexta, 19 de dezembro". */
export function dayHeading(day: string, today: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = `${d} de ${MONTHS[m - 1]}`;
  if (day === today) return `Hoje, ${date}`;
  if (day === addDays(today, 1)) return `Amanhã, ${date}`;
  if (day === addDays(today, -1)) return `Ontem, ${date}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${date}`;
}

/** "Quinta, 17 de dezembro" (o subtítulo da página). */
export function longDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} de ${MONTHS[m - 1]}`;
}

/**
 * Anotações: o mural do dia a dia da locadora (canvas AnotCel/AnotDesk). No celular, a faixa da
 * semana (com "Ver o mês"), os três contadores e as notas como pastas pintadas em duas colunas,
 * com o "+" flutuante; no computador, o mês e o "Para hoje" à esquerda e o mural à direita.
 * A busca e o "Ver todas" de uma ficha (`?vinculo=VEHICLE&id=…`) olham todas as datas. Criar,
 * editar e o histórico abrem em folha.
 */
@Component({
  selector: 'app-notes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    DockActionOffer,
    NotesCalendar,
    NotesWeekStrip,
    NotesCounters,
    NoteBoard,
    NoteResolveSheet,
    NoteUndoToast,
    PopupMotion,
    NotesToday,
    PageCard,
    NoteFormSheet,
    NoteDetailSheet,
    SegmentedTabs,
    FilterChipGroup,
    AlertBanner,
  ],
  templateUrl: './notes-page.html',
  styles: `
    /* Esqueleto do mural em alvenaria: 2 colunas, 3 nas telas bem largas; o vão é o gap-3 do Dashboard. */
    .board { columns: 2; column-gap: 0.75rem; }
    @media (min-width: 1536px) { .board { columns: 3; } }
    .fab { box-shadow: 0 12px 28px -10px var(--color-primary-500), 0 2px 6px rgb(0 0 0 / 0.35); }
  `,
})
export class NotesPage {
  private readonly notes = inject(NotesService);
  private readonly links = inject(NoteLinksService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly toasts = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly can = recordRights('NOTES');
  protected readonly today = todayInBusinessTz();
  protected readonly searchMax = NOTE_SEARCH_MAX;
  /** Alturas dos cartões fantasmas enquanto o mural carrega (o desenho do mural, não uma lista). */
  protected readonly skeleton = [168, 216, 136, 192];

  readonly selectedDay = signal(this.today);
  readonly month = signal('');
  readonly status = signal<StatusFilter>('ALL');
  readonly kind = signal<KindFilter>('ALL');
  /** O que está no campo; `query` é o que foi buscado (depois da pausa na digitação). */
  protected readonly typed = signal('');
  readonly query = signal('');
  readonly entity = signal<{ type: NoteLinkType; id: string } | null>(null);
  /** Chip "Arquivadas": a lista mostra só as arquivadas, de todas as datas. */
  readonly archived = signal(false);

  // Reabrir pela caixinha também é mudança otimista: passa pelo portão da lista (`track`).
  readonly state: NoteListState = new NoteListState((id, status) => this.actions.track(this.notes.setStatus(id, status)));
  /** "Para hoje" do computador: as notas de hoje, com o mesmo concluir otimista. */
  readonly todayState: NoteListState = new NoteListState((id, status) => this.actions.track(this.notes.setStatus(id, status)));
  /** Contagens por tipo dos meses na tela: pontos de cada dia e contagens dos chips. */
  readonly counts = new NotesMonthCounts(
    (m) => this.notes.calendar(m),
    (err) => this.apiErrors.claim(err),
  );
  /** Celular: "Ver o mês" abre o calendário inteiro embaixo da faixa da semana. */
  protected readonly monthOpen = signal(false);
  /** Celular: a lupa do cabeçalho abre o campo de busca. */
  protected readonly searchOpen = signal(false);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly board = viewChild(NoteBoard);
  private readonly injector = inject(Injector);
  /** Nota que acabou de ser concluída: o foco volta ao cartão quando a folha fecha. */
  private justResolved: string | null = null;
  protected readonly days = signal<readonly NoteCalendarDay[]>([]);
  protected readonly calendarLoading = signal(false);
  /** O mês já chegou uma vez: antes disso os contadores mostram traço, não 0. */
  private readonly calendarLoaded = signal(false);
  /** Reclamações abertas de todas as datas; `null` enquanto não chega ou se falhou. */
  protected readonly complaints = signal<number | null>(null);
  protected readonly totals = computed(() =>
    this.calendarLoaded() ? monthTotals(this.days(), this.month()) : null,
  );
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly creating = signal(false);
  protected readonly editing = signal<NoteDto | null>(null);
  protected readonly detail = signal<NoteDto | null>(null);
  /** Nota na folha "Concluir". */
  protected readonly resolving = signal<NoteDto | null>(null);
  /** O detalhe reabre e arquiva por conta própria: o portão da lista precisa saber. */
  protected readonly tracker: NoteTracker = (call) => this.actions.track(call);
  /** Só a lista mais nova, e nenhuma pedida antes de uma mudança otimista, escreve o mural. */
  private readonly gate = new NoteLoadGate({
    first: () => this.load(this.filters(), 0, true),
    // A página em espera só sai se ainda faz sentido: sem erro na lista e com mais por vir.
    more: () => {
      if (!this.error() && this.hasMore()) this.loadMore();
      else this.loading.set(false);
    },
  });
  /** Resolver, reabrir, arquivar, prioridade e arrastar, com o "Desfazer". */
  readonly actions: NoteActions = new NoteActions(this.notes, this.state, {
    changed: () => this.refreshCalendar(),
    // Recarga da própria mudança: um "Carregar mais" em espera continua valendo.
    reload: () => this.load(this.filters(), 0, true),
    total: (delta) => this.total.update((t) => Math.max(0, t + delta)),
    fail: (err, fallback) => this.toasts.error(this.apiErrors.messageFor(err, fallback)),
    info: (message) => this.toasts.info(message),
    begin: () => this.gate.begin(),
    settle: () => this.gate.settle(),
  });

  protected readonly next = inject(UiNext).on;

  protected readonly statusOptions: readonly SegmentedTabsOption<StatusFilter>[] = [
    { value: 'ALL', label: 'Todas' },
    { value: 'OPEN', label: 'Pendentes' },
    { value: 'DONE', label: 'Resolvidas' },
  ];
  /**
   * Chips de tipo com a contagem do dia escolhido (do calendário do mês, já com o filtro de
   * situação). Na busca e na ficha, que olham todas as datas, sem número.
   */
  protected readonly kindOptions = computed<readonly FilterChipOption<KindFilter>[]>(() => {
    const day = this.selectedDay();
    const status = this.status();
    const counts = this.allDates() ? null : countKinds(this.counts.kinds().get(day), status);
    return [
      { value: 'ALL', label: 'Todas', count: counts?.ALL ?? null },
      ...(['TASK', 'NOTE', 'COMPLAINT'] as const).map((k) => ({
        value: k as KindFilter,
        label: PLURAL[k],
        count: counts?.[k] ?? null,
      })),
    ];
  });
  protected readonly subtitle = computed(() => {
    // Só o mês de hoje: navegar o calendário não muda a frase sobre "hoje".
    const t = this.month() === this.today.slice(0, 7) ? this.totals() : null;
    const sep = this.next() ? ', ' : ' · ';
    const open = t ? `${sep}${t.open === 1 ? '1 pendente' : `${t.open} pendentes`} no mês` : '';
    return `${longDay(this.today)}${open}`;
  });

  /** Busca e "Ver todas" de uma ficha olham todas as datas; senão, o dia escolhido. */
  readonly allDates = computed(() => this.query().trim() !== '' || this.entity() !== null || this.archived());

  readonly filters = computed<NoteFilters>(() => {
    const day = this.selectedDay();
    const e = this.entity();
    const status = this.status();
    const kind = this.kind();
    const all = this.allDates();
    return {
      dateField: 'DUE',
      from: all ? null : day,
      to: all ? null : day,
      status: status === 'ALL' ? null : status,
      kind: kind === 'ALL' ? null : kind,
      linkType: e?.type ?? null,
      linkId: e?.id ?? null,
      q: this.query().trim() || null,
      archived: this.archived(),
      size: all ? NOTE_PAGE_MAX : DAY_PAGE,
    };
  });

  protected readonly heading = computed(() => {
    if (this.query().trim()) return 'Resultados da busca';
    if (this.archived()) return 'Arquivadas';
    const e = this.entity();
    if (e) {
      const fromServer = this.state.items().find((n) => n.linkId === e.id)?.linkLabel;
      return `${NOTE_LINK_LABEL[e.type]} · ${fromServer || this.links.labelOf()(e.type, e.id)}`;
    }
    return dayHeading(this.selectedDay(), this.today);
  });
  protected readonly countLine = computed(() => {
    const n = this.total();
    if (this.loading() && this.state.items().length === 0) return ' ';
    return n === 0 ? 'Nada por aqui' : n === 1 ? '1 anotação' : `${n} anotações`;
  });
  protected readonly hasMore = computed(() => this.state.items().length < this.total());
  protected readonly filtered = computed(() => this.status() !== 'ALL' || this.kind() !== 'ALL');
  protected readonly emptyTitle = computed(() => {
    if (this.query().trim()) return 'Nenhuma anotação com essa busca';
    if (this.filtered()) return 'Nada com esses filtros';
    if (this.archived()) return 'Nada arquivado';
    return this.selectedDay() === this.today && !this.entity() ? 'Dia livre por enquanto' : 'Nenhuma anotação aqui';
  });
  protected readonly emptyHint = computed(() => {
    if (this.query().trim() || this.filtered()) return 'Tente outra palavra ou volte para Todas.';
    if (!this.can.change()) return 'As anotações da equipe aparecem aqui.';
    if (this.archived()) return 'O que você arquivar fica aqui, com o histórico.';
    return 'Anote uma tarefa, um combinado ou uma reclamação de cliente.';
  });

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    const type = params.get('vinculo') as NoteLinkType | null;
    const id = params.get('id');
    if (type && LINK_TYPES.includes(type) && id) this.entity.set({ type, id });
    const day = params.get('dia');
    if (isDay(day)) this.selectedDay.set(day);

    effect(() => {
      const f = this.filters();
      untracked(() => this.load(f, 0));
    });
    effect(() => {
      const m = this.month();
      if (m) untracked(() => this.loadCalendar(m));
    });
    // A semana escolhida pode virar o mês, ou ficar num mês que o calendário já deixou: os
    // meses dela também entram nas contagens, para a faixa não perder os pontos.
    effect(() => {
      const m = this.month();
      const others = weekMonths(this.selectedDay()).filter((w) => w !== m);
      if (m && others.length) untracked(() => this.counts.ensure(others));
    });
    this.loadComplaints();
    this.loadToday();
    inject(DestroyRef).onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
      this.actions.clearUndo();
    });
  }

  load(filters: NoteFilters = this.filters(), page = 0, keepMore = false): void {
    this.loading.set(true);
    this.error.set(null);
    const ticket = this.gate.start(page, keepMore);
    // Mudança (ou a lista inteira) em voo: o portão pede esta página de novo quando ela terminar.
    if (ticket === null) return;
    this.notes.list({ ...filters, page }).subscribe({
      next: (res) => {
        // Filtro que já mudou, ou lista anterior a uma mudança otimista: não sobrescreve.
        if (!this.gate.accept(ticket)) return;
        this.state.items.set(page === 0 ? res.content : [...this.state.items(), ...res.content]);
        this.total.set(res.total);
        this.page.set(page);
        this.loading.set(false);
        // Fallback só para nota sem `linkLabel` (resposta antiga): aí o chip busca a lista do tipo.
        for (const n of res.content) if (n.linkType && !n.linkLabel) this.links.ensure(n.linkType);
        this.gate.landed();
      },
      error: (err: unknown) => {
        if (!this.gate.accept(ticket)) return;
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar as anotações.'));
        this.gate.landed();
      },
    });
  }

  private loadCalendar(month: string): void {
    this.calendarLoading.set(true);
    this.notes.calendar(month).subscribe({
      next: (days) => {
        this.counts.set(month, days);
        if (month !== this.month()) return;
        this.days.set(days);
        this.calendarLoading.set(false);
        this.calendarLoaded.set(true);
      },
      error: (err: unknown) => {
        // O calendário é apoio: sem ele a lista continua; nada de pontos inventados.
        this.apiErrors.claim(err);
        this.calendarLoading.set(false);
      },
    });
  }

  private loadComplaints(): void {
    this.notes.list({ kind: 'COMPLAINT', status: 'OPEN', size: 1 }).subscribe({
      next: (res) => this.complaints.set(res.total),
      error: (err: unknown) => {
        // Contador é apoio: sem ele o mural continua, com traço no lugar do número.
        this.apiErrors.claim(err);
        this.complaints.set(null);
      },
    });
  }

  private loadToday(): void {
    // Tamanho máximo: o mural do dia pede `DAY_PAGE`, e o "Para hoje" não pode cortar a lista.
    this.notes.list({ dateField: 'DUE', from: this.today, to: this.today, page: 0, size: NOTE_PAGE_MAX }).subscribe({
      next: (res) => this.todayState.items.set(res.content),
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  /** Depois de criar, concluir, editar ou excluir: o mês, os contadores e o "Para hoje" refletem a mudança. */
  protected refreshCalendar(): void {
    const m = this.month();
    if (m) this.loadCalendar(m);
    for (const w of weekMonths(this.selectedDay())) if (w !== m) this.counts.load(w);
    this.loadComplaints();
    this.loadToday();
  }

  /** Tocar um dia volta para a agenda daquele dia: sai da busca e do filtro de ficha. */
  selectDay(day: string): void {
    this.clearSearch();
    if (this.entity()) this.clearEntity();
    this.selectedDay.set(day);
  }

  /** Faixa da semana do celular: escolher um dia também troca o mês dos pontos e contadores. */
  protected selectWeekDay(day: string): void {
    this.selectDay(day);
    this.month.set(day.slice(0, 7));
  }

  protected onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value.slice(0, NOTE_SEARCH_MAX);
    this.typed.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.query.set(value), SEARCH_DEBOUNCE_MS);
  }

  protected clearSearch(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.typed.set('');
    this.query.set('');
  }

  protected clearEntity(): void {
    this.entity.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  protected loadMore(): void {
    this.load(this.filters(), this.page() + 1);
  }

  /**
   * Caixinha do "Para hoje": pendente abre a folha "Concluir" (a conclusão é obrigatória); feita
   * desmarca, o que reabre a nota no servidor. O mural acompanha.
   */
  toggle(note: NoteDto, from: NoteListState = this.state): void {
    if (note.status === 'OPEN') {
      this.resolving.set(note);
      return;
    }
    const other = from === this.state ? this.todayState : this.state;
    from.toggle(
      note,
      (saved) => {
        other.replace(saved);
        this.refreshCalendar();
      },
      (err) => this.toasts.error(this.apiErrors.messageFor(err, 'Não foi possível mudar o status.')),
    );
  }

  /** Ação redonda, menu ou gesto de um cartão do mural. */
  protected onBoardAction({ note, action }: NoteBoardAction): void {
    switch (action) {
      case 'resolve':
        if (note.status === 'OPEN') this.resolving.set(note);
        return;
      case 'reopen':
        return this.actions.reopen(note);
      case 'prioritize':
        return this.actions.setPriority(note, 'HIGH');
      case 'unprioritize':
        return this.actions.setPriority(note, 'NORMAL');
      case 'moveUp':
      case 'moveDown': {
        const plan = planStep(this.state.items(), note.id, action === 'moveUp' ? 'up' : 'down');
        if (!plan) return;
        this.actions.move(note, plan);
        // O cartão muda de lugar no DOM: o foco vai junto com ele.
        afterNextRender(() => this.board()?.focusCard(note.id), { injector: this.injector });
        return;
      }
      case 'edit':
        return this.openEdit(note);
      case 'archive':
      case 'unarchive': {
        // O cartão sai: o foco vai para o que toma o lugar dele.
        const next = this.board()?.neighbourOf(note.id) ?? null;
        if (action === 'archive') this.actions.archive(note);
        else this.actions.unarchive(note);
        afterNextRender(() => this.board()?.focusCard(next), { injector: this.injector });
        return;
      }
    }
  }

  protected onMoved({ note, plan }: NoteBoardMove): void {
    this.actions.move(note, plan);
  }

  protected onResolved(result: NoteResolved): void {
    this.justResolved = result.archived ? null : result.saved.id;
    this.actions.resolved(result);
    // Arquivada ao concluir: sai do "Para hoje" já, sem esperar a volta do servidor.
    if (result.archived) this.todayState.remove(result.saved.id);
    else this.todayState.replace(result.saved);
  }

  /** A folha fechou: depois de concluir, o foco volta ao cartão (o círculo que abriu a folha sumiu). */
  protected onResolveClosed(): void {
    this.resolving.set(null);
    const id = this.justResolved;
    this.justResolved = null;
    if (id) afterNextRender(() => this.board()?.focusCard(id), { injector: this.injector });
  }

  /** "Concluir" da folha de edição ou do detalhe: troca uma folha pela outra. */
  protected openResolve(note: NoteDto): void {
    this.editing.set(null);
    this.detail.set(null);
    this.resolving.set(note);
  }

  protected toggleArchived(): void {
    this.archived.update((v) => !v);
  }

  /** Celular: abrir a lupa leva o foco ao campo; fechar limpa a busca. */
  protected toggleSearch(): void {
    if (this.searchOpen()) this.clearSearch();
    this.searchOpen.update((v) => !v);
    if (this.searchOpen()) setTimeout(() => this.searchInput()?.nativeElement.focus());
  }

  protected onSaved(created: boolean): void {
    this.toasts.success(created ? 'Anotação criada.' : 'Anotação salva.');
    this.refreshCalendar();
    this.load();
  }

  protected onChanged(note: NoteDto): void {
    this.state.replace(note);
    this.refreshCalendar();
  }

  protected onRemoved(id: string): void {
    this.state.remove(id);
    this.total.update((t) => Math.max(0, t - 1));
    this.toasts.success('Anotação arquivada.');
    this.refreshCalendar();
  }

  protected openEdit(note: NoteDto): void {
    this.detail.set(null);
    this.editing.set(note);
  }

  protected onStale(): void {
    this.creating.set(false);
    this.editing.set(null);
    this.load();
  }
}
