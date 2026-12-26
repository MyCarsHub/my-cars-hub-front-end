import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { Button } from '../../../../components/core/button/button';
import { AccessCatalog } from './access-catalog';

/** The permissions did not arrive: the reason and a way to ask again, or the wait. */
@Component({
  selector: 'app-access-problem',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, Button],
  host: { class: 'block' },
  template: `
    @if (catalog.error(); as message) {
      <app-alert-banner variant="error">
        <p>{{ message }}</p>
        <button appButton="neutral" type="button" class="mt-3" (click)="catalog.load()">
          Tentar novamente
        </button>
      </app-alert-banner>
    } @else {
      <div role="status" aria-label="Carregando as permissões" class="space-y-3">
        <div class="h-24 animate-pulse rounded-3xl bg-placeholder-fill"></div>
        <div class="h-24 animate-pulse rounded-3xl bg-placeholder-fill"></div>
      </div>
    }
  `,
})
export class AccessProblem {
  protected readonly catalog = inject(AccessCatalog);
}
