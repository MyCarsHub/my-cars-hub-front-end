import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { type LinkTab, LinkTabs } from '../../../components/core/link-tabs/link-tabs';
import { AccessService } from '../../../services/access.service';
import { IMPERSONATION_STATE_KEY } from '../../../services/impersonation.context';
import { ROUTE_ACCESS } from '../../../services/route-access';
import { SessionService } from '../../../services/session.service';
import { MEMBERS_ROUTE } from '../../../utils/owner-access-view';
import { HISTORY_ROUTE } from './history-view';

const TABS: readonly [LinkTab, LinkTab] = [
  { label: 'Pessoas', route: MEMBERS_ROUTE },
  { label: 'Atividade', route: HISTORY_ROUTE },
];

/** Who reads the history: Owner and Manager, and never a support session (the server refuses it). */
export function readsHistory(access: AccessService, session: SessionService): boolean {
  return access.admits(ROUTE_ACCESS.settings) && session.getItem(IMPERSONATION_STATE_KEY) === null;
}

/** The tabs **Pessoas | Atividade** of Membros. */
@Component({
  selector: 'app-people-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LinkTabs],
  host: { class: 'block' },
  template: `
    @if (visible) {
      <app-link-tabs ariaLabel="Membros" data-people-tabs [tabs]="tabs" [active]="active()" />
    }
  `,
})
export class PeopleTabs {
  readonly active = input.required<string>();

  protected readonly tabs = TABS;
  protected readonly visible = readsHistory(inject(AccessService), inject(SessionService));
}
