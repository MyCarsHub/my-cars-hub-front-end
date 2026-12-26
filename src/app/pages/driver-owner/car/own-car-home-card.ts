import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { Icon } from '../../../components/core/icon/icon';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { carLook } from '../../../components/vehicles/car-image/car-look';
import { OwnCarService } from '../../../services/own-car.service';
import { formatPlate } from '../../../utils/display-format';
import { carName, kmText } from './own-car.model';

/** His car on the start page (drawing `MdoInicio`), or the way to register it. */
@Component({
  selector: 'app-own-car-home-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage, Icon, RouterLink],
  host: { class: 'block empty:hidden' },
  template: `
    @if (car(); as own) {
      <a
        routerLink="/meu-carro"
        class="press block overflow-hidden rounded-card border border-edge bg-surface text-fg
               focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
        data-own-car
      >
        @if (look(); as art) {
          <app-car-image class="mx-auto max-w-sm px-card pt-card" [body]="art.body" [color]="art.color" sizes="(min-width: 640px) 384px, 80vw" />
        }
        <span class="flex items-center gap-3 p-card">
          <span class="min-w-0 flex-1 text-base wrap-anywhere"
            >{{ name() }}<small class="block text-sm text-fg-muted tabular-nums">{{ line() }}</small></span
          >
          <app-icon name="chevron-right" [size]="20" class="shrink-0 text-fg-faint" />
        </span>
      </a>
    } @else if (car() === null) {
      <a
        routerLink="/meu-carro/novo"
        class="press flex items-center gap-4 rounded-card border border-edge bg-surface p-card text-fg
               focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
        data-own-car-new
      >
        <app-icon name="car" [size]="24" class="shrink-0" />
        <span class="min-w-0 flex-1 text-base"
          >Cadastre o seu carro<small class="block text-sm text-fg-muted">Para ver o custo por km e o que vence</small></span
        >
        <app-icon name="chevron-right" [size]="20" class="shrink-0 text-fg-faint" />
      </a>
    }
  `,
})
export class OwnCarHomeCard {
  /** `undefined` while it reads and when the read fails: an unknown car is never "no car". */
  protected readonly car = toSignal(
    inject(OwnCarService)
      .get()
      .pipe(catchError(() => of(undefined))),
  );
  protected readonly name = computed(() => {
    const car = this.car();
    return car ? carName(car) : '';
  });
  protected readonly look = computed(() => {
    const car = this.car();
    return car && (carLook(car) ?? { body: 'hatch' as const, color: 'white' as const });
  });
  protected readonly line = computed(() => {
    const car = this.car();
    return car ? [formatPlate(car.plate), kmText(car.hodometer)].filter(Boolean).join(', ') : '';
  });
}
