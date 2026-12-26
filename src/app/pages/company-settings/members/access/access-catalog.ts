import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ApiErrorService } from '../../../../services/api-error.service';
import { CompanyMembersService } from '../../../../services/company-members.service';
import type { AccessOptions } from '../../../../types/staff-access-options.types';

const FALLBACK = 'Não foi possível carregar as permissões agora.';

/** The permissions the server offers, read once by each sheet that provides it. */
@Injectable()
export class AccessCatalog {
  private readonly members = inject(CompanyMembersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly options = signal<AccessOptions | null>(null);
  readonly error = signal<string | null>(null);

  load(): void {
    this.error.set(null);
    this.members
      .accessOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.options.set(options),
        error: (e: HttpErrorResponse) => this.error.set(this.apiErrors.messageFor(e, FALLBACK)),
      });
  }
}
