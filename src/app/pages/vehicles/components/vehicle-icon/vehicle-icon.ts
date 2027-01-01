import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Icon } from '../../../../components/core/icon/icon';
import { LEGACY_ICONS, nearestIconSize } from '../../../../components/core/icon/legacy-icons';

export type VehicleIconName =
  | 'fine'
  | 'money'
  | 'card'
  | 'insurance'
  | 'inspection'
  | 'maintenance'
  | 'key'
  | 'car'
  | 'document'
  | 'pen'
  | 'pause'
  | 'tag'
  | 'check'
  | 'plus'
  | 'user'
  | 'calendar'
  | 'clock'
  | 'alert'
  | 'wrench'
  | 'shield'
  | 'camera'
  | 'swap'
  | 'x'
  | 'map-pin';

/** Os ícones das linhas da página do veículo: o `app-icon` com outro nome (ver `legacy-icons.ts`). */
@Component({
  selector: 'app-vehicle-icon',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<app-icon [name]="names[name()]" [size]="snap(size())" />`,
})
export class VehicleIcon {
  protected readonly names = LEGACY_ICONS.vehicle;
  protected readonly snap = nearestIconSize;

  readonly name = input.required<VehicleIconName>();
  readonly size = input(18);
  /** Sem efeito: o desenho do `app-icon` tem o próprio traço. Vistorias ainda o passa. */
  readonly strokeWidth = input(1.8);
}
