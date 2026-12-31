import { IMAGE_LOADER, type ImageLoaderConfig, NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { ThemeService } from '../../../services/theme.service';
import type { CarBody, CarColor } from './car-look';

export type CarAngle = 'three-quarter' | 'side';
/** O fundo atrás do carro: `light` leva sombra (claro ou colorido), `dark` leva reflexo (preto). */
export type CarTone = 'light' | 'dark';

/**
 * A versão faz parte do caminho porque a hospedagem trata a imagem como imutável (`vercel.json`):
 * desenho novo entra em pasta nova, nunca por cima do antigo.
 */
const FOLDER = '/cars/v1';

function carFile({ src, width }: ImageLoaderConfig): string {
  return `${FOLDER}/${src}-${width ?? 480}.webp`;
}

/**
 * O carro 3D do MyCarsHub, para o veículo sem foto. Sem marca e sem placa. A foto que o dono
 * enviou ganha sempre: use este só no ramo "sem foto".
 *
 * Todas as imagens têm o mesmo quadro (2:1), a mesma escala e o mesmo chão, então trocar cor,
 * ângulo ou carroceria não mexe na tela. A largura é a do lugar onde o componente está.
 *
 * O carro de um veículo vem de `carLook()` (`car-look.ts`); sem nada, é o sedã branco.
 * `priority` e `sizes` valem na criação: o `NgOptimizedImage` não aceita trocar depois.
 */
@Component({
  selector: 'app-car-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage],
  providers: [{ provide: IMAGE_LOADER, useValue: carFile }],
  // O tamanho é do host, não da imagem: assim não muda se ela falhar nem num flex centralizado.
  // Na camada `base`, qualquer classe de quem usa (`w-60`, `h-full`) vence, e o carro não estica.
  styles: `
    @layer base {
      :host {
        display: block;
        width: 100%;
        min-width: 0;
        aspect-ratio: 2 / 1;
      }
    }
  `,
  template: `
    <img
      #img
      [ngSrc]="name()"
      ngSrcset="480w, 960w"
      [sizes]="sizes()"
      [priority]="priority()"
      width="960"
      height="480"
      [decoding]="priority() ? 'sync' : 'async'"
      [alt]="alt()"
      class="block w-full h-full object-contain transition-opacity duration-300 ease-out motion-reduce:transition-none"
      [class.opacity-0]="hidden()"
      (load)="state.set('loaded')"
      (error)="onError()"
    />
  `,
})
export class CarImage {
  private readonly theme = inject(ThemeService);
  private readonly img = viewChild.required<string, ElementRef<HTMLImageElement>>('img', {
    read: ElementRef,
  });

  readonly body = input<CarBody>('sedan');
  readonly color = input<CarColor>('white');
  readonly angle = input<CarAngle>('three-quarter');
  /** `null` segue o tema. Em cartão pintado, ou branco no tema escuro, passe `light`. */
  readonly tone = input<CarTone | null>(null);
  /** Vazio = decorativo, o caso comum: o nome do carro já está escrito ao lado. */
  readonly alt = input('');
  /**
   * Imagem principal da tela: baixa na hora, aparece sem esmaecer e é decodificada inteira. Lida aos
   * poucos (`async`), o iPhone a guarda no tamanho em que nasceu e só estica se ela crescer.
   */
  readonly priority = input(false);
  /** Largura do carro na tela. Sem `priority`, o navegador que entende `auto` mede sozinho. */
  readonly sizes = input('240px');

  /** A imagem não baixou: quem usa pode voltar ao ícone. */
  readonly failed = output<void>();

  protected readonly name = computed(() => {
    const tone = this.tone() ?? this.theme.resolved();
    return `${this.body()}-${this.color()}-${this.angle()}-${tone}`;
  });

  /** Carro novo volta a esmaecer quando baixar. */
  protected readonly state = linkedSignal<string, 'loading' | 'loaded' | 'failed'>({
    source: this.name,
    computation: () => 'loading',
  });
  protected readonly hidden = computed(
    () => this.state() === 'failed' || (this.state() === 'loading' && !this.priority()),
  );

  constructor() {
    // Página pré-renderizada: a imagem pode ter chegado, ou falhado, antes de o Angular ouvir.
    afterNextRender(() => {
      const { complete, naturalWidth } = this.img().nativeElement;
      if (complete && naturalWidth > 0) this.state.set('loaded');
      else if (complete) this.onError();
    });
  }

  protected onError(): void {
    this.state.set('failed');
    this.failed.emit();
  }
}
