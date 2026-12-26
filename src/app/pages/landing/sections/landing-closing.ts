import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { CAR_ALT, type LandingStartLink } from '../landing-content';
import { LandingImage } from '../landing-image';
import { LandingStart } from './landing-start';

/** O último convite, no mesmo preto do banner. */
@Component({
  selector: 'app-landing-closing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage, LandingStart],
  template: `
    <div class="text">
      <h2>{{ title() }}</h2>
      <app-landing-start cta="final" [link]="start()" />
    </div>
    <app-landing-image
      name="carro"
      [alt]="carAlt"
      sizes="(min-width: 1100px) 73vw, (min-width: 700px) 99vw, 104vw"
    />
  `,
  styleUrl: './heading.css',
  styles: `
    :host {
      --s: calc(100cqi / 390);
      display: block;
      position: relative;
      overflow: hidden;
      height: calc(330px + 230 * var(--s));
      margin-top: 88px;
      background:
        radial-gradient(
          84% 44% at 16% 88%,
          var(--lp-glow) 0%,
          color-mix(in srgb, var(--lp-orange) 92%, transparent) 36%,
          transparent 78%
        ),
        radial-gradient(
          84% 46% at 104% 58%,
          var(--lp-blue) 0%,
          color-mix(in srgb, var(--lp-blue) 72%, transparent) 34%,
          transparent 78%
        ),
        black;
      color: white;
    }
    /* O chão escurece por cima do carro também. */
    :host::after {
      content: '';
      position: absolute;
      z-index: 1;
      inset: auto 0 0;
      height: 160px;
      background: linear-gradient(transparent, black);
    }
    .text {
      position: relative;
      z-index: 2;
      padding: 40px var(--x) 0;
    }
    h2 {
      font-size: min(46px, 11.8cqi);
    }
    app-landing-start {
      margin-top: 24px;
    }
    app-landing-image {
      position: absolute;
      z-index: 1;
      left: calc(-24 * var(--s));
      bottom: 44px;
      width: calc(404 * var(--s));
    }
    @container lp (min-width: 700px) {
      :host {
        --s: calc(100cqi / 768);
        height: calc(700 * var(--s));
      }
      h2 {
        max-width: 9em;
        font-size: 72px;
      }
      app-landing-image {
        left: calc(-22 * var(--s));
        width: calc(760 * var(--s));
      }
    }
    @container lp (min-width: 1100px) {
      :host {
        --s: calc(100cqi / 1440);
        height: calc(860 * var(--s));
        margin-top: 130px;
        background:
          radial-gradient(
            54% 52% at 34% 92%,
            var(--lp-glow) 0%,
            color-mix(in srgb, var(--lp-orange) 94%, transparent) 36%,
            transparent 78%
          ),
          radial-gradient(
            44% 70% at 102% 46%,
            var(--lp-blue) 0%,
            color-mix(in srgb, var(--lp-blue) 76%, transparent) 34%,
            transparent 78%
          ),
          black;
      }
      .text {
        padding-top: 70px;
      }
      h2 {
        max-width: 8.4em;
        font-size: calc(112 * var(--s));
      }
      app-landing-image {
        left: calc(318 * var(--s));
        bottom: 20px;
        width: calc(1040 * var(--s));
      }
    }
  `,
})
export class LandingClosing {
  readonly title = input.required<string>();
  readonly start = input.required<LandingStartLink>();

  protected readonly carAlt = CAR_ALT;
}
