import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { LandingBlock } from '../landing-content';
import { LandingImage } from '../landing-image';

/** Os cartões grandes, um assunto em cada: tela do sistema, foto, gráfico ou carro. */
@Component({
  selector: 'app-landing-blocks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage],
  template: `
    @for (block of blocks(); track block.title) {
      <article [class]="block.tone" [class.wide]="block.media === 'phone' && block.wide">
        <div class="text">
          <h2>{{ block.title }}</h2>
          <p>{{ block.text }}</p>
        </div>
        @switch (block.media) {
          @case ('phone') {
            <app-landing-image
              class="mobile"
              frame="phone"
              [name]="block.shot.image"
              [alt]="block.shot.alt"
              sizes="(min-width: 1100px) 360px, 280px"
            />
          }
          @case ('chart') {
            <div class="chart">
              <app-landing-image
                [name]="block.shot.image"
                [alt]="block.shot.alt"
                sizes="(min-width: 1100px) 1130px, 940px"
              />
            </div>
          }
          @case ('photo') {
            <app-landing-image
              class="photo"
              [cover]="true"
              [name]="block.shot.image"
              [alt]="block.shot.alt"
              sizes="(min-width: 1100px) 75vw, (min-width: 700px) 110vw, 780px"
            />
          }
          @case ('car') {
            <app-landing-image
              class="car"
              [name]="block.shot.image"
              [alt]="block.shot.alt"
              sizes="(min-width: 1100px) 740px, 420px"
            />
          }
        }
      </article>
    }
  `,
  styleUrls: ['./heading.css', './landing-blocks.css'],
})
export class LandingBlocks {
  readonly blocks = input.required<readonly LandingBlock[]>();
}
