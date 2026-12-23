import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';

const INTEGER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** "87 usuários · página 2 de 5" (count omitted when the total is unknown). */
export function pagerLabel(
  page: number,
  totalPages: number,
  total: number | null,
  noun: readonly [string, string],
): string {
  const where = `Página ${page + 1} de ${totalPages}`;
  if (total === null || !Number.isFinite(total)) return where;
  const count = `${INTEGER.format(total)} ${total === 1 ? noun[0] : noun[1]}`;
  return `${count} · ${where.charAt(0).toLowerCase()}${where.slice(1)}`;
}

/** New look: "1 a 20 de 87 usuários", the rows on screen. Without a total, today's text. */
export function pagerRange(
  page: number,
  totalPages: number,
  total: number | null,
  shown: number,
  noun: readonly [string, string],
): string {
  if (total === null || !Number.isFinite(total) || shown < 1) {
    return pagerLabel(page, totalPages, total, noun);
  }
  // The last page is the only one that may be short, and it ends at the total.
  const from = page + 1 >= totalPages ? total - shown + 1 : page * shown + 1;
  const range = `${INTEGER.format(from)} a ${INTEGER.format(from + shown - 1)}`;
  return `${range} de ${INTEGER.format(total)} ${total === 1 ? noun[0] : noun[1]}`;
}

const NAV =
  'mt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3';
const BUTTON =
  'inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-surface-sunken ' +
  'text-sm font-semibold text-fg-body hover:bg-surface-strong dark:hover:bg-transparent dark:hover:text-fg-strong transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ' +
  'disabled:opacity-40 disabled:cursor-not-allowed';

/** New look: one line at every width, and the two steps are words, not boxes. */
const NEXT_NAV = 'mt-3 flex items-center justify-between gap-3';
const NEXT_BUTTON =
  'inline-flex items-center justify-center min-h-[44px] px-3 rounded-full text-sm font-semibold ' +
  'text-fg cursor-pointer focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-primary-400 disabled:opacity-40 disabled:cursor-not-allowed';

/** The footer of a server-paged `app-data-list`. It emits the target page (0-based). */
@Component({
  selector: 'nav[dataListPager]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-pager': '', 'aria-label': 'Paginação', '[class]': 'next() ? nextNav : nav' },
  template: `
    <p data-pager-text class="text-xs text-fg-subtle tabular-nums next:pl-1 next:text-sm">
      {{ text() }}
    </p>
    <div class="flex gap-2 justify-end next:gap-0">
      <button
        type="button"
        data-page-prev
        [class]="button()"
        [disabled]="!canPrev()"
        (click)="goTo(-1)"
      >
        Anterior
      </button>
      <button
        type="button"
        data-page-next
        [class]="button()"
        [disabled]="!canNext()"
        (click)="goTo(1)"
      >
        Próxima
      </button>
    </div>
  `,
})
export class DataListPager {
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly total = input<number | null>(null);
  /** Rows on screen. */
  readonly shown = input(0);
  readonly noun = input.required<readonly [string, string]>();
  readonly loading = input(false);

  readonly pageChange = output<number>();

  protected readonly next = inject(UiNext).on;
  protected readonly nav = NAV;
  protected readonly nextNav = NEXT_NAV;
  protected readonly button = computed(() => (this.next() ? NEXT_BUTTON : BUTTON));

  protected readonly canPrev = computed(() => !this.loading() && this.page() > 0);
  protected readonly canNext = computed(
    () => !this.loading() && this.page() + 1 < this.totalPages(),
  );
  protected readonly text = computed(() =>
    this.next()
      ? pagerRange(this.page(), this.totalPages(), this.total(), this.shown(), this.noun())
      : pagerLabel(this.page(), this.totalPages(), this.total(), this.noun()),
  );

  protected goTo(delta: -1 | 1): void {
    if (delta < 0 ? !this.canPrev() : !this.canNext()) return;
    this.pageChange.emit(this.page() + delta);
  }
}
