import { IMAGE_LOADER, NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon } from '../../components/core/icon/icon';
import type { IconName } from '../../components/core/icon/icon-set';
import { HERO_CAR, heroCarFile } from '../../components/vehicles/car-image/hero-car';
import { initialOf } from '../invite-landing/invite-look/initial-of';

export interface DonePlace {
  readonly icon: IconName;
  readonly name: string;
}

/** Last screen of a registration behind an invite: the person is in, and one button goes on. */
@Component({
  selector: 'app-invite-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, Icon],
  providers: [{ provide: IMAGE_LOADER, useValue: heroCarFile }],
  styleUrl: './invite-done.css',
  template: `
    <main class="done">
      <div class="done-top">
        <span class="iv-mark" aria-hidden="true">{{ initial() }}</span>
        <span class="wrap-anywhere">{{ companyName() }}</span>
      </div>
      <h1>Você está dentro{{ firstName() ? ', ' + firstName() : '' }}.</h1>
      <p class="done-note">
        Você já faz parte de {{ companyName() }} como {{ roleLabel() }}.
        {{ note() }}
      </p>
      <p class="sr-only">{{ step() }}</p>
      <div class="done-car">
        <img
          [ngSrc]="car"
          ngSrcset="960w, 1536w, 1900w"
          sizes="(min-width: 1024px) 75vw, (min-width: 768px) 980px, 560px"
          width="1900"
          height="933"
          priority
          alt=""
        />
      </div>
      <div class="done-foot">
        @if (places().length > 0) {
          <ul class="done-pills" aria-label="O que você já pode abrir">
            @for (place of places(); track place.name) {
              <li>
                <span><app-icon [name]="place.icon" /></span>{{ place.name }}
              </li>
            }
          </ul>
        }
        <button type="button" class="done-go press press-soft" (click)="go.emit()">
          {{ action() }}
          <span aria-hidden="true"><app-icon name="arrow-right" [size]="28" /></span>
        </button>
      </div>
    </main>
  `,
})
export class InviteDone {
  readonly companyName = input.required<string>();
  readonly roleLabel = input.required<string>();
  readonly firstName = input('');
  readonly note = input('');
  /** "Passo 3 de 3": only read aloud, the screen itself says it is over. */
  readonly step = input('');
  readonly places = input<readonly DonePlace[]>([]);
  readonly action = input('Ir para o painel');
  readonly go = output<void>();

  protected readonly car = HERO_CAR;
  protected readonly initial = computed(() => initialOf(this.companyName()));
}
