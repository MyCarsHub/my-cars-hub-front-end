import { ChangeDetectionStrategy, Component } from '@angular/core';

import { FleetIpva } from './components/fleet-ipva';

/** IPVA da frota inteira, por exercício (STORY-VEHICLE-FINANCE): a página é o `FleetIpva`. */
@Component({
  selector: 'app-ipva-fleet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FleetIpva],
  template: `<app-fleet-ipva />`,
})
export class IpvaFleet {}
