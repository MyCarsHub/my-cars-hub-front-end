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
} from '@angular/core';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { FilterButton, FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { Icon } from '../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip, StatusChipTone } from '../../components/core/status-chip/status-chip';
import { SummaryGrid } from '../../components/core/summary-grid/summary-grid';
import { FilterChipGroup } from '../../components/filter-chip-group/filter-chip-group';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { NewsTabs } from '../../components/news-tabs/news-tabs';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { FeedbackSort, FeedbackStatus, FeedbackTaskResponse } from '../../types/feedback.types';

type StatusFilter = 'ALL' | FeedbackStatus;

export const NEXT_STATUS_LABELS: Readonly<Record<FeedbackStatus, string>> = {
  BACKLOG: 'Em análise',
  PLANNED: 'Planejado',
  IN_PROGRESS: 'Em desenvolvimento',
  DONE: 'Concluído',
  REJECTED: 'Rejeitado',
};

const TONES: Readonly<Record<FeedbackStatus, StatusChipTone>> = {
  BACKLOG: 'neutral',
  PLANNED: 'amber',
  IN_PROGRESS: 'blue',
  DONE: 'green',
  REJECTED: 'red',
};

const BOARD: readonly FeedbackStatus[] = ['BACKLOG', 'PLANNED', 'IN_PROGRESS', 'DONE'];
const STATUSES: readonly FeedbackStatus[] = [...BOARD, 'REJECTED'];
/** Uma coluna por situação só onde cabem quatro. */
const WIDE = '(min-width: 1280px)';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Roadmap no visual novo. Só apresentação: os dados, as permissões e cada ação continuam na
 * página `Roadmap`, que recebe de volta o que a pessoa pediu. Busca e situação filtram o que já
 * está na tela.
 */
@Component({
  selector: 'app-roadmap-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    DataListMenuItem,
    FilterButton,
    FilterChipGroup,
    FilterSheet,
    Icon,
    KpiCard,
    ListChevron,
    ListGroup,
    ListRow,
    NewsTabs,
    StatusChip,
    SummaryGrid,
  ],
  host: { class: 'block min-w-0 space-y-4 lg:space-y-5' },
  template: `
    <div class="flex items-center gap-2">
      <label for="roadmap-search" class="sr-only">Buscar ideia</label>
      <input
        id="roadmap-search"
        type="search"
        autocomplete="off"
        placeholder="Buscar ideia"
        [value]="query()"
        (input)="onSearch($event)"
        class="flex-1 min-w-0 lg:max-w-md min-h-11 px-4 rounded-button bg-surface border border-edge-field
               text-base lg:text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary-400"
      />
      <app-filter-button [count]="sort() === 'new' ? 1 : 0" (pressed)="openSort()" />
    </div>

    <app-news-tabs active="roadmap" />

    <section app-summary-grid aria-label="Resumo das ideias">
      @for (card of cards(); track card.label; let i = $index) {
        <div
          app-kpi-card
          [variant]="card.variant"
          [label]="card.label"
          [icon]="card.icon"
          [stagger]="i"
          [value]="card.value"
          [detail]="card.detail"
          [loading]="firstLoad()"
        ></div>
      }
    </section>

    <app-filter-chip-group
      ariaLabel="Situação"
      [scrollable]="true"
      [options]="statusOptions()"
      [value]="filter()"
      (selectionChange)="filter.set($event)"
    />

    @if (firstLoad()) {
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" aria-hidden="true">
        @for (bone of bones; track bone) {
          <div class="h-44 rounded-card bg-placeholder-fill motion-safe:animate-pulse"></div>
        }
      </div>
    } @else {
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-start" data-board>
        @for (column of columns(); track column.key) {
          <div [class]="column.grouped ? 'flex flex-col gap-3 min-w-0' : 'contents'">
            @for (task of column.tasks; track task.id) {
              <article
                class="relative flex min-w-0 flex-col gap-3 rounded-card bg-surface border border-edge p-card"
                [attr.data-task]="task.id"
              >
                <div class="flex min-h-11 items-center justify-between gap-2">
                  <app-status-chip [tone]="tones[task.status]" size="sm">
                    {{ labels[task.status] }}
                  </app-status-chip>
                  @if (canEdit()(task) || canDelete()(task) || isAdmin()) {
                    <app-actions-menu
                      class="relative z-10"
                      [label]="'Ações da sugestão ' + task.title"
                      [heading]="task.title"
                    >
                      @if (canEdit()(task)) {
                        <button type="button" dataListMenuItem (click)="edit.emit(task)">
                          <app-icon name="edit" [size]="24" />
                          Editar
                        </button>
                      }
                      @if (isAdmin()) {
                        @for (status of statuses; track status) {
                          @if (status !== task.status) {
                            <button
                              type="button"
                              dataListMenuItem
                              (click)="moved.emit({ task, status })"
                            >
                              <app-icon name="swap" [size]="24" />
                              Mover para {{ labels[status] }}
                            </button>
                          }
                        }
                      }
                      @if (canDelete()(task)) {
                        <button
                          type="button"
                          dataListMenuItem="danger"
                          (click)="removed.emit({ task, admin: false })"
                        >
                          <app-icon name="trash" [size]="24" />
                          Excluir
                        </button>
                      }
                      @if (isAdmin()) {
                        <button
                          type="button"
                          dataListMenuItem="danger"
                          (click)="removed.emit({ task, admin: true })"
                        >
                          <app-icon name="trash" [size]="24" />
                          Excluir como admin
                        </button>
                      }
                    </app-actions-menu>
                  }
                </div>

                <h3 class="m-0 text-lg font-medium leading-snug text-fg wrap-anywhere">
                  <!-- O alvo do título cobre o cartão; menu e voto ficam por cima. -->
                  <button
                    type="button"
                    class="text-left after:absolute after:inset-0 after:rounded-card focus:outline-none
                           focus-visible:after:ring-2 focus-visible:after:ring-primary-400"
                    [attr.aria-label]="'Ver detalhes da sugestão ' + task.title"
                    (click)="opened.emit(task)"
                  >
                    {{ task.title }}
                  </button>
                </h3>

                @if (isAdmin() && task.authorName) {
                  <p class="m-0 text-xs text-fg-muted truncate">{{ task.authorName }}</p>
                }
                @if (task.description) {
                  <p class="m-0 text-sm text-fg-muted line-clamp-3 wrap-anywhere">
                    {{ task.description }}
                  </p>
                }
                @if (task.adminNote && task.status === 'REJECTED') {
                  <p class="m-0 text-sm text-fg-muted wrap-anywhere">
                    Nota do time: {{ task.adminNote }}
                  </p>
                }

                <button
                  type="button"
                  class="press relative z-10 self-start min-h-11 px-4 rounded-full inline-flex items-center gap-2
                         text-sm font-medium tabular-nums focus:outline-none focus-visible:ring-2
                         focus-visible:ring-primary-400 disabled:opacity-60"
                  [class]="task.hasVoted ? 'bg-fg text-canvas' : 'bg-chip-neutral text-fg'"
                  [disabled]="!!fuelPending()[task.id]"
                  [attr.aria-pressed]="task.hasVoted"
                  [attr.aria-label]="
                    (task.hasVoted ? 'Remover combustível' : 'Dar combustível') +
                    ', ' +
                    task.fuelCount
                  "
                  (click)="fuel.emit(task)"
                >
                  <app-icon name="fuel" [size]="20" />
                  <span>{{ task.fuelCount }}</span>
                  <span>{{ task.hasVoted ? 'Você apoiou' : 'Apoiar' }}</span>
                </button>
              </article>
            }
          </div>
        }
      </div>
      @if (shown().length === 0) {
        <p class="m-0 py-8 text-center text-sm text-fg-muted" data-empty>
          {{ query().trim() ? 'Nenhuma ideia com esse texto.' : 'Nada por aqui ainda.' }}
        </p>
      }
    }

    @if (filter() !== 'REJECTED') {
      <app-list-group>
        <button type="button" appListRow data-rejected (click)="filter.set('REJECTED')">
          <span class="min-w-0 flex-1 text-left">
            <span class="block text-base text-fg">Rejeitadas</span>
            <span class="block text-sm text-fg-muted">{{ rejectedSummary() }}</span>
          </span>
          <app-list-chevron />
        </button>
      </app-list-group>
    }

    @if (sortOpen()) {
      <app-filter-sheet
        applyLabel="Ver resultado"
        (cleared)="draft.set('fuel')"
        (applied)="sortChange.emit(draft())"
        (closed)="sortOpen.set(false)"
      >
        <div class="space-y-2">
          <p class="m-0 text-sm font-semibold text-fg">Ordenar por</p>
          <app-filter-chip-group
            ariaLabel="Ordenar por"
            [options]="sortOptions"
            [value]="draft()"
            (selectionChange)="draft.set($event)"
          />
        </div>
      </app-filter-sheet>
    }
  `,
})
export class RoadmapNext {
  /** Todas as sugestões carregadas, já na ordem escolhida. */
  readonly tasks = input.required<readonly FeedbackTaskResponse[]>();
  readonly sort = input.required<FeedbackSort>();
  readonly loading = input(false);
  readonly isAdmin = input(false);
  readonly fuelPending = input<Readonly<Record<string, boolean>>>({});
  readonly canEdit = input.required<(task: FeedbackTaskResponse) => boolean>();
  readonly canDelete = input.required<(task: FeedbackTaskResponse) => boolean>();

  readonly sortChange = output<FeedbackSort>();
  readonly opened = output<FeedbackTaskResponse>();
  readonly edit = output<FeedbackTaskResponse>();
  readonly removed = output<{ task: FeedbackTaskResponse; admin: boolean }>();
  readonly moved = output<{ task: FeedbackTaskResponse; status: FeedbackStatus }>();
  readonly fuel = output<FeedbackTaskResponse>();

  protected readonly labels = NEXT_STATUS_LABELS;
  protected readonly tones = TONES;
  protected readonly statuses = STATUSES;
  protected readonly bones = [0, 1, 2, 3];
  protected readonly sortOptions: readonly { value: FeedbackSort; label: string }[] = [
    { value: 'fuel', label: 'Mais combustível' },
    { value: 'new', label: 'Mais novas' },
  ];

  protected readonly query = signal('');
  protected readonly filter = signal<StatusFilter>('ALL');
  protected readonly sortOpen = signal(false);
  protected readonly draft = signal<FeedbackSort>('fuel');
  private readonly wide = signal(false);

  protected readonly firstLoad = computed(() => this.loading() && this.tasks().length === 0);
  private readonly live = computed(() => this.tasks().filter((t) => t.status !== 'REJECTED'));

  protected readonly shown = computed(() => {
    const filter = this.filter();
    const list = filter === 'ALL' ? this.live() : this.tasks().filter((t) => t.status === filter);
    const query = this.query().trim().toLocaleLowerCase('pt-BR');
    if (!query) return list;
    return list.filter((t) =>
      `${t.title} ${t.description ?? ''}`.toLocaleLowerCase('pt-BR').includes(query),
    );
  });

  protected readonly columns = computed(() => {
    const list = this.shown();
    if (this.filter() !== 'ALL' || !this.wide()) {
      return [{ key: 'list', grouped: false, tasks: list }];
    }
    return BOARD.map((status) => ({
      key: status as string,
      grouped: true,
      tasks: list.filter((t) => t.status === status),
    }));
  });

  protected readonly statusOptions = computed(() => {
    const count = (status: FeedbackStatus) => this.tasks().filter((t) => t.status === status).length;
    return [
      { value: 'ALL' as StatusFilter, label: 'Todas', count: this.live().length },
      ...STATUSES.map((status) => ({
        value: status as StatusFilter,
        label: status === 'REJECTED' ? 'Rejeitadas' : NEXT_STATUS_LABELS[status],
        count: count(status),
      })),
    ];
  });

  protected readonly cards = computed(() => {
    const live = this.live();
    const of = (status: FeedbackStatus) => live.filter((t) => t.status === status);
    const votes = live.reduce((sum, t) => sum + t.fuelCount, 0);
    const done = of('DONE');
    const doing = of('IN_PROGRESS');
    const planned = of('PLANNED').length;
    return [
      {
        variant: 'primary' as const,
        label: 'Combustível',
        icon: 'fuel' as const,
        value: votes,
        detail: `${plural(votes, 'Voto', 'Votos')} em ${live.length} ${plural(live.length, 'ideia', 'ideias')}`,
      },
      {
        variant: 'light' as const,
        label: 'Concluídas',
        icon: 'check' as const,
        value: done.length,
        detail: done[0]?.title ?? 'Nenhuma ainda',
      },
      {
        variant: 'blue' as const,
        label: 'Fazendo agora',
        icon: 'wrench' as const,
        value: doing.length,
        detail: doing[0]?.title ?? 'Nada no momento',
      },
      {
        variant: 'white' as const,
        label: 'Na fila',
        icon: 'clock' as const,
        value: planned + of('BACKLOG').length,
        detail: `${planned} já ${plural(planned, 'planejada', 'planejadas')}`,
      },
    ];
  });

  protected readonly rejectedSummary = computed(() => {
    const n = this.tasks().length - this.live().length;
    return n === 0 ? 'Nenhuma até agora' : `${n} ${plural(n, 'ideia', 'ideias')}`;
  });

  constructor() {
    const media = inject(DOCUMENT).defaultView?.matchMedia?.(WIDE);
    if (!media) return;
    this.wide.set(media.matches);
    const change = (event: MediaQueryListEvent) => this.wide.set(event.matches);
    media.addEventListener?.('change', change);
    inject(DestroyRef).onDestroy(() => media.removeEventListener?.('change', change));
  }

  protected openSort(): void {
    this.draft.set(this.sort());
    this.sortOpen.set(true);
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
}
