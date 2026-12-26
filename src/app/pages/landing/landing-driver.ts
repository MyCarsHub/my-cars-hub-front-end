import { ChangeDetectionStrategy, Component } from '@angular/core';

import { DRIVER_OWNER_LANDING } from './content/driver-owner';
import { LandingPage } from './landing-page';

/** `/motorista-dono`. Quem decide se ela aparece no Google é `driver-landing-open.ts`. */
@Component({
  selector: 'app-landing-driver',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingPage],
  template: `<app-landing-page [content]="content" />`,
})
export class LandingDriver {
  protected readonly content = DRIVER_OWNER_LANDING;
}
