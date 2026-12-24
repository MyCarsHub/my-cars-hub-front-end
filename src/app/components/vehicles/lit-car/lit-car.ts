import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import { CarImage } from '../car-image/car-image';

/**
 * O carro 3D com um feixe de luz que passa duas vezes por cima dele enquanto `lit` (a empresa está
 * esperando o servidor, ou a cena acabou de entrar). O feixe só aparece dentro do desenho do carro.
 * Decorativo. A largura é a do lugar onde está.
 */
@Component({
  selector: 'app-lit-car',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage],
  host: { class: 'block relative', 'aria-hidden': 'true' },
  template: `
    <app-car-image tone="light" [priority]="true" [sizes]="sizes()" />
    @if (lit() && picture(); as url) {
      <span
        class="absolute inset-0 overflow-hidden"
        [style.mask]="url"
        [style.-webkit-mask]="url"
        data-lit-car
        ><i class="ray absolute inset-y-0 left-0 w-3/10"></i
      ></span>
    }
  `,
  styles: `
    .ray {
      background: linear-gradient(90deg, transparent, var(--color-brand-blue), transparent);
      transform: translateX(-130%);
    }
    @media (prefers-reduced-motion: no-preference) {
      .ray {
        animation: lit-car-ray 1050ms cubic-bezier(0.45, 0, 0.4, 1) 2;
      }
    }
    @keyframes lit-car-ray {
      to {
        transform: translateX(330%);
      }
    }
  `,
})
export class LitCar {
  readonly lit = input(false);
  readonly sizes = input('310px');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly picture = signal<string | null>(null);

  constructor() {
    // O mesmo arquivo que já está na tela, para o feixe não pedir outro.
    effect(() => {
      if (!this.lit()) return;
      const src = this.host.querySelector('img')?.currentSrc;
      this.picture.set(src ? `url("${src}") 0 0 / 100% 100% no-repeat` : null);
    });
  }
}
