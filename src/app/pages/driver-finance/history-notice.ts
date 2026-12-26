import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../components/core/icon/icon';
import { ListChevron, ListRow } from '../../components/core/list-group/list-group';
import { ddmmyyyy } from './driver-finance.calc';
import type { LedgerHistory } from './driver-finance.types';

/**
 * Without the plan, the driver with his own car sees the last months. When there is something older,
 * this says that it exists, from when, and takes him to the plan. Nothing to say, nothing drawn.
 */
@Component({
  selector: 'app-history-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ListChevron, ListRow, RouterLink],
  host: { class: 'block empty:hidden' },
  template: `@if (text(); as line) {
      <a appListRow routerLink="/meu-plano" class="rounded-card! border border-edge bg-surface!" data-history-older>
        <app-icon name="clock" [size]="24" class="shrink-0" />
        <span class="t"><b>Você tem lançamentos mais antigos</b><small>{{ line }}</small></span>
        <app-list-chevron />
      </a>
    }`,
})
export class HistoryNotice {
  readonly history = input<LedgerHistory | null | undefined>(null);

  protected readonly text = computed(() => {
    const history = this.history();
    if (!history?.limited || !history.hasOlder) return null;
    const when = history.visibleFrom ? `São de antes de ${ddmmyyyy(history.visibleFrom)}. ` : '';
    return `${when}Nada foi apagado. Com o plano, você vê tudo.`;
  });
}
