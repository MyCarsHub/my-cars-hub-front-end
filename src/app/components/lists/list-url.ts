import { DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { isUuid } from '../../utils/uuid';
import { ListAddresses, pathOf } from './list-return';

/** The page of the list in the address, counted from 1 as people read it. */
const PAGE = 'pagina';

/**
 * The filters and the page of a list, kept in the address: leaving for a record and coming back
 * finds the list as it was, and the link can be shared. A page uses it through `ListLoad`.
 *
 * It replaces the current entry, so Back leaves the list instead of undoing one filter at a time.
 * Parameters it was not given (a campaign, another widget) stay.
 */
export class ListUrl {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly addresses = inject(ListAddresses);
  private readonly life = inject(DestroyRef);

  text(key: string): string {
    return this.route.snapshot.queryParamMap.get(key)?.trim() ?? '';
  }

  /** The id of a record, or '' when the address brings anything else. */
  id(key: string): string {
    const value = this.text(key);
    return isUuid(value) ? value : '';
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

  /** The address the list was opened with is where a record goes back to. */
  remember(): void {
    this.addresses.remember(this.router.url);
  }

  /**
   * Empty, `false` and the first page leave the address. Does nothing once the page is gone or
   * another page is on its way: a navigation of ours would cancel that one, or pull the person back.
   */
  save(filters: Readonly<Record<string, string | boolean>>, page = 0): void {
    if (this.life.destroyed || this.leaving()) return;
    const queryParams: Record<string, string | null> = { [PAGE]: page > 0 ? `${page + 1}` : null };
    for (const [key, value] of Object.entries(filters)) {
      queryParams[key] = value === true ? 'true' : value || null;
    }
    const target = {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge' as const,
    };
    this.addresses.remember(this.router.serializeUrl(this.router.createUrlTree([], target)));
    void this.router.navigate([], { ...target, replaceUrl: true });
  }

  /** Another page is already on its way. */
  leaving(): boolean {
    const going = this.router.currentNavigation();
    if (!going) return false;
    return pathOf(`${going.finalUrl ?? going.extractedUrl}`) !== pathOf(this.router.url);
  }
}

/**
 * The page to load instead, when the one asked for came back empty but the list is not (the last
 * record of the last page was deleted, or the link is old). `null` = the answer is good.
 */
export function pageInstead(
  answer: {
    readonly content?: readonly unknown[];
    readonly total?: number;
    readonly size?: number;
  },
  page: number,
): number | null {
  const total = answer.total ?? 0;
  if (page === 0 || total === 0 || (answer.content?.length ?? 0) > 0) return null;
  const last = Math.max(0, Math.ceil(total / (answer.size || total)) - 1);
  return last < page ? last : 0;
}
