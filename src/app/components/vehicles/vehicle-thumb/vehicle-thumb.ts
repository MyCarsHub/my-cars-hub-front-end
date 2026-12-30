import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  linkedSignal,
} from '@angular/core';

import type { VehicleType } from '../../../types/vehicle.types';
import { Icon } from '../../core/icon/icon';
import { CHOICE_FILL } from '../../core/selection-marker/selection-marker';
import { CarImage } from '../car-image/car-image';
import { carLook } from '../car-image/car-look';

/** What the screen knows about the vehicle. Only what it has: the rest falls back. */
export interface VehicleThumbSource {
  readonly photoUrl?: string | null;
  readonly type?: VehicleType | null;
  readonly model?: string | null;
  readonly color?: string | null;
}

/**
 * The picture of a vehicle in a list row: the photo the owner uploaded; without it (or when it
 * does not load) our drawn car in the body and colour of the vehicle; the icon for what has no
 * drawing (motorcycle, pickup, van). Decorative: the plate is written beside it.
 */
@Component({
  selector: 'app-vehicle-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage, Icon],
  host: {
    'aria-hidden': 'true',
    '[attr.data-vehicle-picture]': 'kind()',
    class:
      'relative grid h-14.5 w-19 lg:h-9 lg:w-12 place-items-center overflow-hidden rounded-field lg:rounded-xl ' +
      `text-fg-muted ${CHOICE_FILL}`,
  },
  template: `
    @switch (kind()) {
      @case ('photo') {
        <img
          [attr.loading]="eager() ? 'eager' : 'lazy'"
          [attr.decoding]="eager() ? 'sync' : 'async'"
          [src]="vehicle().photoUrl"
          alt=""
          class="absolute inset-0 size-full object-cover"
          (error)="photoBroken.set(true)"
        />
      }
      @case ('car') {
        @if (look(); as car) {
          <app-car-image
            [sizes]="sizes()"
            [priority]="eager()"
            [body]="car.body"
            [color]="car.color"
            (failed)="carBroken.set(true)"
          />
        }
      }
      @default {
        <app-icon name="car" />
      }
    }
  `,
})
export class VehicleThumb {
  readonly vehicle = input.required<VehicleThumbSource>();
  /** How wide the drawn car is shown, for whoever gives the picture another size. */
  readonly sizes = input('76px');

  /** For the picture that is itself the scene: it is there on the first frame. */
  readonly eager = input(false, { transform: booleanAttribute });

  protected readonly look = computed(() => carLook(this.vehicle()));

  /** Tied to the ADDRESS, not to the vehicle: a signed link that expired comes back as a new one. */
  protected readonly photoBroken = linkedSignal({
    source: () => this.vehicle().photoUrl,
    computation: () => false,
  });
  protected readonly carBroken = linkedSignal({ source: this.look, computation: () => false });

  protected readonly kind = computed<'photo' | 'car' | 'icon'>(() => {
    if (this.vehicle().photoUrl && !this.photoBroken()) return 'photo';
    return this.look() && !this.carBroken() ? 'car' : 'icon';
  });
}
