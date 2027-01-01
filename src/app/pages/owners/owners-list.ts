import { ChangeDetectionStrategy, Component } from '@angular/core';

import { OwnersOverview } from './owners-overview';

/** Proprietários, página única: a lista e o repasse de cada um são do `OwnersOverview`. */
@Component({
  selector: 'app-owners-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OwnersOverview],
  template: `<app-owners-overview />`,
})
export class OwnersList {}
