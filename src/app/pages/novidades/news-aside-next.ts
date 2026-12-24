import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { IconRow } from '../../components/core/icon-row/icon-row';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { FeedbackService } from '../../services/feedback.service';

/**
 * Coluna ao lado das Novidades (visual novo): o que vem do Roadmap e o atalho para sugerir.
 * Falhar aqui só esconde a lista: a página é das novidades.
 */
@Component({
  selector: 'app-news-aside-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconRow, ListChevron, ListGroup, ListRow],
  host: { class: 'grid min-w-0 gap-x-3 sm:grid-cols-2 sm:items-start xl:grid-cols-1' },
  template: `
    @if (ahead().length) {
      <app-list-group heading="O que vem por aí" data-news-ahead>
        <a groupNote routerLink="/roadmap" class="min-h-11 inline-flex items-end pb-2 px-1.5 text-sm font-semibold text-primary-700 dark:text-primary-400">
          Roadmap
        </a>
        @for (row of ahead(); track row.id) {
          <a appListRow routerLink="/roadmap">
            <app-icon-row class="flex-1" [icon]="row.icon" [title]="row.title" [detail]="row.detail" />
            <app-list-chevron />
          </a>
        }
      </app-list-group>
    }
    <app-list-group heading="Tem uma ideia?">
      <a appListRow routerLink="/roadmap">
        <app-icon-row class="flex-1" icon="edit" title="Sugerir melhoria" detail="As mais votadas sobem na fila" />
        <app-list-chevron />
      </a>
    </app-list-group>
  `,
})
export class NewsAsideNext {
  private readonly ideas = toSignal(
    inject(FeedbackService)
      .loadTasks({ status: ['IN_PROGRESS', 'PLANNED'], sort: 'fuel', size: 2 })
      .pipe(
        map((res) => res.content ?? []),
        catchError(() => of([])),
      ),
    { initialValue: [] },
  );

  protected readonly ahead = computed(() =>
    this.ideas().slice(0, 2).map((task) => ({
      id: task.id,
      title: task.title,
      icon: task.status === 'IN_PROGRESS' ? ('wrench' as const) : ('calendar' as const),
      detail: task.status === 'IN_PROGRESS' ? 'Em desenvolvimento' : 'Planejado',
    })),
  );
}
