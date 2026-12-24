import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { Button } from '../../core/button/button';
import { Icon } from '../../core/icon/icon';
import type { IconName } from '../../core/icon/icon-set';
import { CHOICE_FILL } from '../../core/selection-marker/selection-marker';

/** An empty list with something to explain: a title over the text, and its own icon. */
export interface DataListNote {
  readonly title?: string;
  readonly text: string;
  readonly icon?: IconName;
}

export type DataListWords = string | DataListNote;

/** Why there is no row: nothing exists yet, the filters hide everything, or the load failed. */
export type DataListStateKind = 'empty' | 'no-match' | 'error';

/**
 * What a list shows in place of its rows. `empty` takes the page's own action by projection; the
 * other two always offer the way out in one tap: "Limpar filtros" or "Tentar de novo".
 */
@Component({
  selector: 'div[dataListState]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon],
  host: { class: 'text-center py-10 space-y-3', '[attr.role]': 'role()' },
  template: `
    <div
      class="w-14 h-14 rounded-full flex items-center justify-center mx-auto"
      [class]="next() ? nextDisc : 'bg-surface-sunken'"
      aria-hidden="true"
    >
      @if (icon(); as name) {
        <app-icon [name]="name" [size]="24" />
      } @else {
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="text-fg-faint"
        >
          <path d="M22 12h-6l-2 3h-4l-2-3H2" />
          <path
            d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
          />
        </svg>
      }
    </div>
    @if (words().title; as title) {
      <h3 class="text-xl leading-6.5 font-bold text-balance text-fg" data-empty-title>{{ title }}</h3>
    }
    <p
      data-empty-text
      [class]="words().title ? 'mx-auto max-w-105 text-pretty next:text-fg-muted!' : ''"
      class="text-sm text-fg-subtle next:text-base next:text-fg-body"
      [textContent]="words().text"
    ></p>
    @if (wayOut(); as label) {
      <button type="button" appButton="neutral" data-list-way-out (click)="solve.emit()">
        {{ label }}
      </button>
    }
    <ng-content />
  `,
})
export class DataListState {
  readonly kind = input.required<DataListStateKind>({ alias: 'dataListState' });
  readonly text = input.required<DataListWords>();
  readonly solve = output<void>();

  protected readonly words = computed<DataListNote>(() => {
    const text = this.text();
    return typeof text === 'string' ? { text } : text;
  });
  protected readonly next = inject(UiNext).on;
  protected readonly nextDisc = `${CHOICE_FILL} text-fg-muted`;

  protected readonly icon = computed(() => {
    if (this.kind() === 'error') return 'alert' as const;
    if (this.kind() === 'no-match') return 'search' as const;
    return this.next() ? (this.words().icon ?? 'folder') : null;
  });
  protected readonly wayOut = computed(() => {
    if (this.kind() === 'error') return 'Tentar de novo';
    return this.kind() === 'no-match' ? 'Limpar filtros' : null;
  });
  /** Only what answers something the person did is announced. */
  protected readonly role = computed(() => {
    if (this.kind() === 'error') return 'alert';
    return this.kind() === 'no-match' ? 'status' : null;
  });
}

/** Loading rows: today's plain blocks, or the shape of the row in the new look. */
@Component({
  selector: 'div[dataListSkeleton]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-loading': '',
    role: 'status',
    'aria-label': 'Carregando',
    '[class]': "next() ? 'space-y-6 py-1' : 'space-y-2 ' + area()",
  },
  template: `
    @for (n of rows; track n) {
      @if (next()) {
        <div class="flex items-center gap-3.5 animate-pulse motion-reduce:animate-none">
          <div
            class="shrink-0 bg-placeholder-fill"
            [class]="wide() ? 'h-14.5 w-19 rounded-field' : 'size-12 rounded-full'"
          ></div>
          <div class="grow space-y-2">
            <div class="h-4 w-2/5 rounded-full bg-placeholder-fill"></div>
            <div class="h-4 w-3/5 rounded-full bg-placeholder-fill"></div>
          </div>
        </div>
      } @else {
        <div class="h-14 rounded-xl animate-pulse motion-reduce:animate-none" [class]="fill"></div>
      }
    }
  `,
})
export class DataListSkeleton {
  /** Today's list area, which the loading rows sit on. */
  readonly area = input.required<string>();
  /** The rows have the photo of a vehicle, not a circle. */
  readonly wide = input(false);

  protected readonly next = inject(UiNext).on;
  protected readonly rows = [0, 1, 2, 3];
  /** The plain row in light; in dark the shared placeholder fill, never the row tone. */
  protected readonly fill = 'bg-surface dark:bg-placeholder-fill';
}
