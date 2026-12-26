import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { CAR_ALT, type LandingContent } from '../landing-content';
import { LandingImage } from '../landing-image';
import { LandingStart } from './landing-start';

/** O banner preto: título, texto, botão e a cena com computador, celular e carro. */
@Component({
  selector: 'app-landing-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage, LandingStart],
  template: `
    <div class="glow" aria-hidden="true"></div>
    <div class="text">
      <h1>{{ banner().title }}</h1>
      <div>
        <p>{{ banner().text }}</p>
        <app-landing-start cta="hero" />
      </div>
    </div>
    <div class="scene">
      <app-landing-image
        class="screen"
        frame="desktop"
        [name]="banner().desktop.image"
        [alt]="banner().desktop.alt"
        [priority]="true"
        sizes="(min-width: 1100px) 56vw, (min-width: 700px) 58vw, 88vw"
      />
      <app-landing-image
        class="mobile"
        frame="phone"
        [name]="banner().phone.image"
        [alt]="banner().phone.alt"
        [priority]="true"
        sizes="(min-width: 1100px) 16vw, (min-width: 700px) 30vw, 37vw"
      />
      <app-landing-image
        class="car"
        name="carro"
        [alt]="carAlt"
        [priority]="true"
        sizes="(min-width: 1100px) 48vw, (min-width: 700px) 78vw, 71vw"
      />
    </div>
  `,
  styleUrls: ['./heading.css', './landing-banner.css'],
})
export class LandingBanner {
  readonly banner = input.required<LandingContent['banner']>();

  protected readonly carAlt = CAR_ALT;
}
