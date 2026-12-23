import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

import { Icon } from '../core/icon/icon';

/**
 * `missing` = falta enviar · `optional` = vazio, sem cobrança · `sending` = envio em voo ·
 * `failed` = o envio não foi ·
 * `filled` = tem arquivo · `sent` = já subiu e não troca aqui · `gated` = tem arquivo e o tipo não
 * aceita outro.
 */
export type AttachmentState = 'missing' | 'optional' | 'sending' | 'failed' | 'filled' | 'sent' | 'gated';

const NOTE: Record<AttachmentState, string> = {
  missing: 'text-rose-700 dark:text-rose-300 font-medium',
  optional: 'text-fg-subtle',
  sending: 'text-fg-subtle',
  failed: 'text-rose-700 dark:text-rose-300 font-medium',
  filled: 'text-fg-subtle',
  sent: 'text-emerald-700 dark:text-emerald-400 font-medium',
  gated: 'text-fg-subtle',
};

/**
 * Um anexo com cara de folha de papel: a folha branca quando tem arquivo; a moldura tracejada com o
 * "+" quando falta. É um botão só (quem usa decide se abre o arquivo ou o seletor); os 3 pontos do
 * arquivo entram projetados (`app-actions-menu`). Peça só do visual novo.
 */
@Component({
  selector: 'app-attachment-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'group/tile relative block min-w-0' },
  styles: `
    /* Papel é branco nos dois temas; a dobra e as linhas são o preto da marca, mais fraco. */
    .sheet {
      position: relative;
      width: 46%;
      height: 85%;
      color: var(--color-black);
      background: var(--color-white);
      clip-path: polygon(0 0, 70% 0, 100% 22.5%, 100% 100%, 0 100%);
    }
    .sheet::before {
      content: '';
      position: absolute;
      top: 0;
      right: 0;
      width: 30%;
      height: 22.5%;
      background: color-mix(in srgb, currentColor 22%, transparent);
      clip-path: polygon(0 0, 100% 100%, 0 100%);
    }
    .lines {
      position: absolute;
      inset: 34% 16% 14%;
      background: repeating-linear-gradient(
        color-mix(in srgb, currentColor 16%, transparent) 0 3px,
        transparent 3px 10px
      );
    }
    .photo {
      position: absolute;
      inset: 32% 14% 16%;
      border-radius: 3px;
      overflow: hidden;
      background: color-mix(in srgb, currentColor 14%, transparent);
    }
    .photo::before {
      content: '';
      position: absolute;
      inset: 40% 0 0;
      background: color-mix(in srgb, currentColor 30%, transparent);
      clip-path: polygon(0 100%, 34% 20%, 56% 62%, 72% 36%, 100% 100%);
    }
  `,
  template: `
    <button
      type="button"
      class="press block w-full text-left disabled:cursor-not-allowed rounded-card
             focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      [disabled]="disabled()"
      [attr.aria-label]="ariaLabel()"
      (click)="pressed.emit()"
    >
      <span
        class="relative flex aspect-4/3 w-full items-end justify-center overflow-hidden rounded-card"
        [class]="empty() ? 'border-2 border-dashed border-edge-field' : 'bg-fg/[0.07]'"
        aria-hidden="true"
      >
        @if (shownImage(); as src) {
          <img
            [src]="src"
            alt=""
            class="absolute inset-0 size-full object-cover"
            [class.opacity-25]="waiting()"
            (error)="brokenImage.set(src)"
            data-tile-image
          />
        } @else if (empty()) {
          <!-- A folha que falta, só no contorno, com a ponta dobrada. -->
          <svg
            class="w-1/2 text-edge-field"
            viewBox="0 0 92 122"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
          >
            <path d="M1 124V9a8 8 0 0 1 8-8h56l26 26v97M65 1v18a8 8 0 0 0 8 8h18" />
          </svg>
        } @else {
          <span class="sheet" [class.opacity-25]="waiting()"
            ><span [class]="photo() ? 'photo' : 'lines'"></span
          ></span>
        }
        @if (empty() || state() === 'sending' || state() === 'failed') {
          <span class="absolute inset-0 grid place-items-center">
            @if (state() === 'sending') {
              <span
                class="size-14 animate-spin rounded-full border-4 border-fg/[0.18] border-t-brand-blue motion-reduce:animate-none"
              ></span>
            } @else {
              <span
                class="grid size-12 place-items-center rounded-full bg-black text-white dark:bg-white dark:text-black"
              >
                <app-icon [name]="state() === 'failed' ? 'refresh' : 'plus'" [size]="24" />
              </span>
            }
          </span>
        }
      </span>
      <span class="mt-2 block group-has-[app-actions-menu]/tile:pr-11" [class.pr-11]="canCancel()">
        <span class="block text-base leading-snug font-medium text-fg break-words">{{
          label()
        }}</span>
        <span
          class="block text-sm"
          [class]="noteClass()"
          [class.truncate]="state() !== 'failed'"
          data-testid="attachment-note"
          >{{ note() }}</span
        >
      </span>
      @if (hint()) {
        <span class="mt-0.5 block text-sm text-fg-subtle break-words">{{ hint() }}</span>
      }
    </button>
    @if (canCancel()) {
      <button
        type="button"
        class="press absolute right-0 bottom-0 grid size-11 place-items-center rounded-full text-fg-muted
               focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500"
        [attr.aria-label]="'Cancelar envio de ' + label()"
        (click)="cancelled.emit()"
      >
        <app-icon name="close" [size]="20" />
      </button>
    }
    <!-- Os 3 pontos do arquivo, ao lado do nome: irmão do botão, porque botão não vai dentro de botão. -->
    <div class="pointer-events-none absolute inset-x-0 top-0 flex justify-end pt-[75%]">
      <div class="pointer-events-auto pt-0.5"><ng-content select="app-actions-menu" /></div>
    </div>
  `,
})
export class AttachmentTile {
  readonly state = input.required<AttachmentState>();
  readonly label = input.required<string>();
  /** A linha de baixo: "Falta enviar", o nome do arquivo, "Enviado". */
  readonly note = input.required<string>();
  /** O que cabe ali ("Frente e verso."), por extenso. */
  readonly hint = input('');
  /** O arquivo é uma foto, não um documento. */
  readonly photo = input(false, { transform: booleanAttribute });
  /** Endereço da foto, quando ela pode ser vista: ocupa a folha inteira. */
  readonly image = input<string | null>(null);
  readonly ariaLabel = input.required<string>();
  readonly disabled = input(false);
  /** Durante o envio, mostra o "×" que o interrompe. */
  readonly cancelable = input(false, { transform: booleanAttribute });
  readonly pressed = output<void>();
  readonly cancelled = output<void>();

  /** A foto que não abriu volta a ser a folha desenhada. */
  protected readonly brokenImage = signal<string | null>(null);
  protected readonly shownImage = computed(() =>
    this.image() === this.brokenImage() ? null : this.image(),
  );

  protected readonly canCancel = computed(() => this.cancelable() && this.state() === 'sending');
  /** A folha fica apagada atrás do que está por cima dela. */
  protected readonly waiting = computed(() =>
    ['sending', 'failed', 'gated'].includes(this.state()),
  );

  protected readonly empty = computed(
    () => this.state() === 'missing' || this.state() === 'optional',
  );
  protected readonly noteClass = computed(() => NOTE[this.state()]);
}
