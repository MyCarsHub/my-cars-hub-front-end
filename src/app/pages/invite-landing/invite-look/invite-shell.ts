import { IMAGE_LOADER, NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { HERO_CAR, heroCarFile } from '../../../components/vehicles/car-image/hero-car';
import { initialOf } from './initial-of';

/** The paint of the scene: light (team), blue (driver, owner of a company), black (vehicle owner). */
export type InviteTone = 'light' | 'blue' | 'black';
/** The white car, always with its ground shadow: no floor reflection, no light on the black. */
export type InviteCar = 'side' | 'front';

/** From this length on, the title of a wide screen takes a smaller size, so the car stays in view. */
const LONG_TITLE = 32;

/**
 * An invite screen: the painted scene with the car, and the sheet with what is asked. On a phone
 * and a tablet the sheet comes under the scene; on a computer it is a card beside it.
 *
 * `focus` is for a task (code, terms, payment): on a phone only the sheet shows, so the sheet
 * brings its own `h1` with the id given in `labelledBy`.
 */
@Component({
  selector: 'app-invite-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, RouterLink, CarImage],
  providers: [{ provide: IMAGE_LOADER, useValue: heroCarFile }],
  host: { class: 'block' },
  template: `
    <main class="iv-pal iv-{{ tone() }}" [class.iv-focus]="focus()">
      <div class="iv-hero iv-{{ tone() }}">
        <div class="iv-brand">
          @if (markCompany() && companyName()) {
            <span class="iv-company">
              <span class="iv-mark" aria-hidden="true">{{ initial() }}</span>
              <span>{{ companyName() }}</span>
            </span>
          }
          <a
            routerLink="/"
            class="press inline-flex min-h-11 items-center"
            aria-label="MyCarsHub, início"
          >
            <img [ngSrc]="logo()" width="173" height="23" priority alt="" />
          </a>
        </div>
        @if (focus()) {
          <p class="iv-tx" [class.iv-long]="long()">{{ title() }}</p>
        } @else {
          <h1 class="iv-tx" [id]="labelledBy()" [class.iv-long]="long()">{{ title() }}</h1>
        }
        @if (lead()) {
          <p class="iv-sb">{{ lead() }}</p>
        }
        <div class="iv-car" [class.iv-car-34]="car() === 'front'" [class.iv-dimmed]="dimCar()">
          @switch (car()) {
            @case ('front') {
              <img
                [ngSrc]="heroCar"
                ngSrcset="960w, 1536w, 1900w"
                sizes="(min-width: 1024px) 68vw, (min-width: 768px) 740px, 436px"
                width="1900"
                height="933"
                priority
                alt=""
              />
            }
            @case ('side') {
              <app-car-image angle="side" tone="light" [priority]="true" [sizes]="carSizes" />
            }
          }
        </div>
      </div>
      <section class="iv-sheet" [attr.aria-labelledby]="labelledBy()">
        <ng-content />
      </section>
    </main>
  `,
})
export class InviteShell {
  readonly tone = input<InviteTone>('light');
  readonly car = input<InviteCar>('side');
  readonly title = input.required<string>();
  readonly lead = input('');
  readonly companyName = input('');
  /** An invite that ended: the car steps back. */
  readonly dimCar = input(false);
  /** The company signs the scene (its own cars, its own business); the brand moves to the side. */
  readonly markCompany = input(false);
  readonly focus = input(false);
  readonly labelledBy = input('invite-title');

  protected readonly heroCar = HERO_CAR;
  protected readonly carSizes = '(min-width: 1024px) 68vw, (min-width: 768px) 740px, 436px';
  protected readonly initial = computed(() => initialOf(this.companyName()));
  protected readonly long = computed(() => this.title().length > LONG_TITLE);
  protected readonly logo = computed(() =>
    this.tone() === 'black'
      ? 'svg/logo-my-cars-hub-complete-dark.svg'
      : 'svg/logo-my-cars-hub-complete.svg',
  );
}
