import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { LandingStageBanner } from '../landing-content';
import { LandingImage } from '../landing-image';

/** O palco do banner: a foto cobre tudo e os celulares ficam por cima. O segundo só cabe no computador. */
@Component({
  selector: 'app-landing-stage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage],
  template: `
    <app-landing-image
      class="photo"
      [cover]="true"
      [name]="banner().photo.image"
      [alt]="banner().photo.alt"
      [priority]="true"
      sizes="(min-width: 1100px) 96vw, (min-width: 700px) 960px, 705px"
    />
    @for (phone of banner().phones; track phone.image) {
      <app-landing-image
        class="mobile"
        frame="phone"
        [name]="phone.image"
        [alt]="phone.alt"
        [priority]="$first"
        sizes="(min-width: 1100px) 276px, (min-width: 700px) 236px, 158px"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      z-index: 1;
      overflow: hidden;
      height: 470px;
      margin: 26px 12px 0;
      border-radius: 36px;
    }
    :host::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(90deg, rgb(0 0 0 / 0.45), transparent 60%);
    }
    app-landing-image {
      position: absolute;
    }
    .photo {
      --focus: 92% 50%;
      inset: 0;
    }
    .mobile {
      z-index: 2;
      left: 16px;
      top: 142px;
      width: 172px;
    }
    .mobile + .mobile {
      display: none;
    }
    @container lp (min-width: 700px) {
      :host {
        height: 640px;
        margin: 34px 12px 12px;
      }
      .mobile {
        left: 40px;
        top: 90px;
        width: 250px;
      }
    }
    @container lp (min-width: 1100px) {
      :host {
        height: 620px;
        margin: 52px 16px 16px;
        border-radius: 32px;
      }
      .photo {
        --focus: 50% 34%;
      }
      .mobile {
        left: 88px;
        top: 72px;
        width: 290px;
      }
      .mobile + .mobile {
        display: block;
        left: 404px;
        top: 132px;
      }
    }
  `,
})
export class LandingStage {
  readonly banner = input.required<LandingStageBanner>();
}
