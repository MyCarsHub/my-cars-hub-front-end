import { IMAGE_LOADER, type ImageLoaderConfig, NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Arquivos `<path>-<largura>.webp` em `public/`. Imagem trocada = pasta nova (`v2`), por causa do cache. */
const IMAGES = {
  'painel-computador': {
    path: 'landing/v1/painel-computador',
    widths: [960, 1600, 2240],
    ratio: [2240, 1440],
  },
  'painel-celular': { path: 'landing/v1/painel-celular', widths: [480, 780], ratio: [780, 1688] },
  'alugueis-celular': {
    path: 'landing/v1/alugueis-celular',
    widths: [520, 780],
    ratio: [780, 1688],
  },
  'multas-celular': { path: 'landing/v1/multas-celular', widths: [520, 780], ratio: [780, 1688] },
  'ganhos-celular': { path: 'landing/v1/ganhos-celular', widths: [520, 780], ratio: [780, 1688] },
  'custos-celular': { path: 'landing/v1/custos-celular', widths: [520, 780], ratio: [780, 1688] },
  'metas-celular': { path: 'landing/v1/metas-celular', widths: [520, 780], ratio: [780, 1688] },
  'vistoria-celular': {
    path: 'landing/v1/vistoria-celular',
    widths: [520, 780],
    ratio: [780, 1688],
  },
  'prestacao-computador': {
    path: 'landing/v1/prestacao-computador',
    widths: [960, 1600, 2560],
    ratio: [2560, 1600],
  },
  'prestacao-celular': {
    path: 'landing/v1/prestacao-celular',
    widths: [480, 780],
    ratio: [780, 1688],
  },
  'dono-celular': { path: 'landing/v1/dono-celular', widths: [520, 780], ratio: [780, 1688] },
  'proprietarios-celular': {
    path: 'landing/v1/proprietarios-celular',
    widths: [520, 780],
    ratio: [780, 1688],
  },
  'recebido-e-lucro': {
    path: 'landing/v1/recebido-e-lucro',
    widths: [1200, 2072],
    ratio: [2072, 1100],
  },
  'motorista-ao-volante': {
    path: 'landing/v1/motorista-ao-volante',
    widths: [900, 1800],
    ratio: [1800, 1200],
  },
  'carro-frente': { path: 'landing/v1/carro-frente', widths: [420], ratio: [420, 318] },
  'carro-traseira': { path: 'landing/v1/carro-traseira', widths: [640, 1100], ratio: [1100, 591] },
  carro: {
    path: 'cars/hero/v1/sedan-white-three-quarter-light',
    widths: [960, 1536, 1900],
    ratio: [1900, 933],
  },
} as const;

export type LandingImageName = keyof typeof IMAGES;

/** Sem `width` é o `src` puro, de quem não entende `srcset`: vai a maior. */
function imageFile({ src, width, loaderParams }: ImageLoaderConfig): string {
  return `/${src}-${width ?? loaderParams?.['largest']}.webp`;
}

/**
 * Uma imagem da página pública: webp, com tamanho reservado, preguiçosa, no tamanho certo para a
 * tela. `frame` desenha o aparelho em volta. A largura vem de quem usa, pelo elemento.
 */
@Component({
  selector: 'app-landing-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage],
  providers: [{ provide: IMAGE_LOADER, useValue: imageFile }],
  host: {
    '[class.phone]': "frame() === 'phone'",
    '[class.desktop]': "frame() === 'desktop'",
    '[class.cover]': 'cover()',
  },
  template: `
    <img
      [ngSrc]="image().path"
      [ngSrcset]="srcset()"
      [loaderParams]="{ largest: image().widths.at(-1) }"
      [sizes]="sizes()"
      [width]="image().ratio[0]"
      [height]="image().ratio[1]"
      [priority]="priority()"
      [alt]="alt()"
    />
  `,
  styles: `
    :host {
      display: block;
      flex: none;
    }
    img {
      display: block;
      width: 100%;
      max-width: none;
      height: auto;
    }
    :host(.cover) img {
      height: 100%;
      object-fit: cover;
      object-position: var(--focus, 50% 50%);
    }
    :host(.phone),
    :host(.desktop) {
      --bezel: 7px;
      padding: var(--bezel);
      background: var(--color-neutral-900);
      box-shadow:
        0 0 0 1px var(--color-neutral-700),
        0 30px 70px rgb(0 0 0 / 0.55);
    }
    :host(.phone) {
      border-radius: var(--radius, 38px);
    }
    :host(.desktop) {
      border-radius: var(--radius, 20px);
    }
    :host(.phone) img {
      border-radius: calc(var(--radius, 38px) - var(--bezel));
    }
    :host(.desktop) img {
      border-radius: calc(var(--radius, 20px) - var(--bezel) + 1px);
    }
  `,
})
export class LandingImage {
  readonly name = input.required<LandingImageName>();
  readonly alt = input.required<string>();
  readonly sizes = input.required<string>();
  readonly frame = input<'phone' | 'desktop' | null>(null);
  readonly cover = input(false);
  readonly priority = input(false);

  protected readonly image = computed(() => IMAGES[this.name()]);
  protected readonly srcset = computed(() =>
    this.image()
      .widths.map((width) => `${width}w`)
      .join(', '),
  );
}
