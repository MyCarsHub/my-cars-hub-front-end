import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { FilterChipGroup, FilterChipOption } from '../../components/filter-chip-group/filter-chip-group';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { SegmentedTabs, SegmentedTabsOption } from '../../components/core/segmented-tabs/segmented-tabs';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { NoteDetailSheet } from '../../components/notes/note-detail-sheet';
import { NoteFormSheet } from '../../components/notes/note-form-sheet';
import { NoteListState } from '../../components/notes/note-list-state';
import { NoteRow } from '../../components/notes/note-row';
import { NotesCalendar } from '../../components/notes/notes-calendar';
import { ApiErrorService } from '../../services/api-error.service';
import { NoteLinksService } from '../../services/note-links.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import {
  NOTE_KIND_LABEL,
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

export type StatusFilter = 'ALL' | NoteStatus;
export type KindFilter = 'ALL' | NoteKind;

const LINK_TYPES: readonly NoteLinkType[] = ['VEHICLE', 'RENTAL', 'INSPECTION', 'DRIVER', 'OWNER'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const SEARCH_DEBOUNCE_MS = 250;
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

/**
 * Anotações: o dia a dia da locadora. Calendário do mês (ponto laranja onde há pendente, verde
 * onde há feita) e a lista do dia escolhido; a busca e o "Ver todas" de uma ficha
 * (`?vinculo=VEHICLE&id=…`) olham todas as datas. Criar, editar e o histórico abrem em folha.
 */
@Component({
  selector: 'app-notes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    NotesCalendar,
    NoteRow,
    NoteFormSheet,
    NoteDetailSheet,
    SegmentedTabs,
    FilterChipGroup,
    AlertBanner,
  ],
  templateUrl: './notes-page.html',
  styles: `
    .note-enter { animation: note-in 280ms cubic-bezier(0.32, 0.72, 0, 1) both; animation-delay: calc(min(var(--i), 8) * 35ms); }
    @keyframes note-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .note-enter { animation: none; } }
  `,
})
export class NotesPage {
  private readonly notes = inject(NotesService);
  private readonly links = inject(NoteLinksService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly toasts = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly today = todayInBusinessTz();
  protected readonly searchMax = NOTE_SEARCH_MAX;

  readonly selectedDay = signal(this.today);
  readonly month = signal('');
  readonly status = signal<StatusFilter>('ALL');
  readonly kind = signal<KindFilter>('ALL');
  /** O que está no campo; `query` é o que foi buscado (depois da pausa na digitação). */
  protected readonly typed = signal('');
  readonly query = signal('');
  readonly entity = signal<{ type: NoteLinkType; id: string } | null>(null);

  readonly state = new NoteListState((id, status) => this.notes.setStatus(id, status));
  protected readonly days = signal<readonly NoteCalendarDay[]>([]);
  protected readonly calendarLoading = signal(false);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly creating = signal(false);
  protected readonly editing = signal<NoteDto | null>(null);
  protected readonly detail = signal<NoteDto | null>(null);

  protected readonly statusOptions: readonly SegmentedTabsOption<StatusFilter>[] = [
    { value: 'ALL', label: 'Todas' },
    { value: 'OPEN', label: 'Pendentes' },
    { value: 'DONE', label: 'Feitas' },
  ];
  protected readonly kindOptions: readonly FilterChipOption<KindFilter>[] = [
    { value: 'ALL', label: 'Todos os tipos' },
    ...(['TASK', 'NOTE', 'COMPLAINT'] as const).map((k) => ({ value: k as KindFilter, label: NOTE_KIND_LABEL[k] })),
  ];

  /** Busca e "Ver todas" de uma ficha olham todas as datas; senão, o dia escolhido. */
  readonly allDates = computed(() => this.query().trim() !== '' || this.entity() !== null);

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
      size: all ? NOTE_PAGE_MAX : DAY_PAGE,
    };
  });

  protected readonly heading = computed(() => {
    if (this.query().trim()) return 'Resultados da busca';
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
    return n === 0 ? 'Nada por aqui' : n === 1 ? '1 nota' : `${n} notas`;
  });
  protected readonly hasMore = computed(() => this.state.items().length < this.total());
  protected readonly filtered = computed(() => this.status() !== 'ALL' || this.kind() !== 'ALL');
  protected readonly emptyTitle = computed(() => {
    if (this.query().trim()) return 'Nenhuma nota com essa busca';
    if (this.filtered()) return 'Nada com esses filtros';
    return this.selectedDay() === this.today && !this.entity() ? 'Dia livre por enquanto' : 'Nenhuma nota aqui';
  });
  protected readonly emptyHint = computed(() =>
    this.query().trim() || this.filtered()
      ? 'Tente outra palavra ou volte para Todas.'
      : 'Anote uma tarefa, um recado ou uma reclamação de cliente.',
  );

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
    inject(DestroyRef).onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
  }

  load(filters: NoteFilters = this.filters(), page = 0): void {
    this.loading.set(true);
    this.error.set(null);
    this.notes.list({ ...filters, page }).subscribe({
      next: (res) => {
        // Resposta de um filtro que já mudou não sobrescreve a lista nova.
        if (filters !== this.filters()) return;
        this.state.items.set(page === 0 ? res.content : [...this.state.items(), ...res.content]);
        this.total.set(res.total);
        this.page.set(page);
        this.loading.set(false);
        // Fallback só para nota sem `linkLabel` (resposta antiga): aí o chip busca a lista do tipo.
        for (const n of res.content) if (n.linkType && !n.linkLabel) this.links.ensure(n.linkType);
      },
      error: (err: unknown) => {
        if (filters !== this.filters()) return;
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar as anotações.'));
      },
    });
  }

  private loadCalendar(month: string): void {
    this.calendarLoading.set(true);
    this.notes.calendar(month).subscribe({
      next: (days) => {
        if (month !== this.month()) return;
        this.days.set(days);
        this.calendarLoading.set(false);
      },
      error: (err: unknown) => {
        // O calendário é apoio: sem ele a lista continua; nada de pontos inventados.
        this.apiErrors.claim(err);
        this.calendarLoading.set(false);
      },
    });
  }

  protected refreshCalendar(): void {
    if (this.month()) this.loadCalendar(this.month());
  }

  /** Tocar um dia volta para a agenda daquele dia: sai da busca e do filtro de ficha. */
  selectDay(day: string): void {
    this.clearSearch();
    if (this.entity()) this.clearEntity();
    this.selectedDay.set(day);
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

  toggle(note: NoteDto): void {
    this.state.toggle(
      note,
      () => this.refreshCalendar(),
      (err) => this.toasts.error(this.apiErrors.messageFor(err, 'Não foi possível mudar o status.')),
    );
  }

  protected onSaved(created: boolean): void {
    this.toasts.success(created ? 'Nota criada.' : 'Nota salva.');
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
    this.toasts.success('Nota excluída.');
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
