import { ChangeDetectionStrategy, Component } from '@angular/core';

import { MANAGEMENT_COMPANY_LANDING } from './content/management-company';
import { LandingPage } from './landing-page';

/** `/administradora` */
@Component({
  selector: 'app-landing-management',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingPage],
  template: `<app-landing-page [content]="content" />`,
})
export class LandingManagement {
  protected readonly content = MANAGEMENT_COMPANY_LANDING;
}
