import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { TenantResetRegistry } from '../../services/tenant-reset.registry';

/**
 * The last address of each list, filters and page included, so that "Voltar" on a record finds the
 * list as it was. `ListLoad` writes it, only in the new look. Filters hold ids and typed names of
 * the company: leaving the company or the session empties it.
 */
@Injectable({ providedIn: 'root' })
export class ListAddresses {
  private readonly last = new Map<string, string>();

  constructor() {
    inject(TenantResetRegistry).register(() => this.last.clear());
  }

  remember(url: string): void {
    this.last.set(pathOf(url), url);
  }

  /** `null` = the list was not opened in this session, or it had no filter and no page. */
  of(path: string): string | null {
    const url = this.last.get(path);
    return url && url !== path ? url : null;
  }
}

/** The address without query and fragment. */
export function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

export interface ListReturn {
  /** For `app-back-link` and `routerLink`. */
  readonly link: string;
  go(): void;
}

/**
 * The way back to a list, from a record: its last address, or the bare path. Create it in an
 * injection context: `protected readonly list = listReturn('/veiculos');`
 */
export function listReturn(path: string): ListReturn {
  const router = inject(Router);
  const url = inject(ListAddresses).of(path);
  if (url === null) return { link: path, go: () => void router.navigate([path]) };
  const tree = router.parseUrl(url);
  return {
    // `routerLink` takes a UrlTree, and only through one keeps the query of a ready address;
    // `BackLink.link` is typed without it.
    link: tree as unknown as string,
    go: () => void router.navigateByUrl(tree),
  };
}
