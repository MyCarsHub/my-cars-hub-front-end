import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CAR_ALT, type LandingContent, type LandingStartLink } from '../landing-content';
import { LandingImage } from '../landing-image';
import { LandingStage } from './landing-stage';
import { LandingStart } from './landing-start';

/** O banner preto: título, texto, botão e a cena (computador, celular e carro) ou o palco com foto. */
@Component({
  selector: 'app-landing-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage, LandingStage, LandingStart],
  template: `
    <div class="glow" aria-hidden="true"></div>
    <div class="text">
      <h1>{{ banner().title }}</h1>
      <div>
        <p>{{ banner().text }}</p>
        <app-landing-start cta="hero" [link]="start()" />
      </div>
    </div>
    @if (stage(); as stage) {
      <app-landing-stage [banner]="stage" />
    }
    @if (scene(); as scene) {
      <div class="scene">
        <app-landing-image
          class="screen"
          frame="desktop"
          [name]="scene.desktop.image"
          [alt]="scene.desktop.alt"
          [priority]="true"
          sizes="(min-width: 1100px) 56vw, (min-width: 700px) 58vw, 88vw"
        />
        <app-landing-image
          class="mobile"
          frame="phone"
          [name]="scene.phone.image"
          [alt]="scene.phone.alt"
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
    }
  `,
  styleUrls: ['./heading.css', './landing-banner.css'],
})
export class LandingBanner {
  readonly banner = input.required<LandingContent['banner']>();
  readonly start = input.required<LandingStartLink>();

  protected readonly stage = computed(() => {
    const banner = this.banner();
    return 'photo' in banner ? banner : null;
  });
  protected readonly scene = computed(() => {
    const banner = this.banner();
    return 'desktop' in banner ? banner : null;
  });

  protected readonly carAlt = CAR_ALT;
}
