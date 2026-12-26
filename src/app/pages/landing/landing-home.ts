import { ChangeDetectionStrategy, Component } from '@angular/core';

import { RENTAL_COMPANY_LANDING } from './content/rental-company';
import { LandingPage } from './landing-page';

/** `/` */
@Component({
  selector: 'app-landing-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingPage],
  template: `<app-landing-page [content]="content" />`,
})
export class LandingHome {
  protected readonly content = RENTAL_COMPANY_LANDING;
}
