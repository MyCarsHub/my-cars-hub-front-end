import { inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** The page of the list in the address, counted from 1 as people read it. */
const PAGE = 'pagina';

/**
 * The filters and the page of a list, kept in the address: leaving for a record and coming back
 * finds the list as it was, and the link can be shared. Create it in an injection context:
 *
 * ```ts
 * private readonly url = new ListUrl();
 * ngOnInit() { this.search.set(this.url.text('busca')); this.reload(this.url.page()); }
 * // after a filter or a page change, never on the first load:
 * this.url.save({ busca: this.search(), vendidos: this.sold() }, page);
 * ```
 *
 * It replaces the current entry, so Back leaves the list instead of undoing one filter at a time.
 * Parameters it was not given (a campaign, another widget) stay.
 */
export class ListUrl {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  text(key: string): string {
    return this.route.snapshot.queryParamMap.get(key)?.trim() ?? '';
  }

  flag(key: string): boolean {
    return this.text(key) === 'true';
  }

  /** The value only when it is one of `allowed`; an old or hand-typed link falls back. */
  oneOf<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
    const value = this.text(key);
    return allowed.find((option) => option === value) ?? fallback;
  }

  /** 0-based, like the API. */
  page(): number {
    const page = Number(this.text(PAGE));
    return Number.isInteger(page) && page > 1 ? page - 1 : 0;
  }

  /** Empty, `false` and the first page leave the address. */
  save(filters: Readonly<Record<string, string | boolean>>, page = 0): void {
    const queryParams: Record<string, string | null> = { [PAGE]: page > 0 ? `${page + 1}` : null };
    for (const [key, value] of Object.entries(filters)) {
      queryParams[key] = value === true ? 'true' : value || null;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

/**
 * The page to load instead, when the one asked for came back empty but the list is not (the last
 * record of the last page was deleted, or the link is old). `null` = the answer is good.
 */
export function pageInstead(
  answer: { readonly content?: readonly unknown[]; readonly total?: number; readonly size?: number },
  page: number,
): number | null {
  const total = answer.total ?? 0;
  if (page === 0 || total === 0 || (answer.content?.length ?? 0) > 0) return null;
  const last = Math.max(0, Math.ceil(total / (answer.size || total)) - 1);
  return last < page ? last : 0;
}
