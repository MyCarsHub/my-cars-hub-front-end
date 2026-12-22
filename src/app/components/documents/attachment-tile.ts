import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../core/icon/icon';

/**
 * `missing` = falta enviar · `optional` = vazio, sem cobrança · `sending` = envio em voo ·
 * `filled` = tem arquivo · `sent` = já subiu e não troca aqui · `gated` = tem arquivo e o tipo não
 * aceita outro.
 */
export type AttachmentState = 'missing' | 'optional' | 'sending' | 'filled' | 'sent' | 'gated';

const NOTE: Record<AttachmentState, string> = {
  missing: 'text-rose-700 dark:text-rose-300 font-medium',
  optional: 'text-fg-subtle',
  sending: 'text-fg-subtle',
  filled: 'text-fg-subtle',
  sent: 'text-emerald-700 dark:text-emerald-400 font-medium',
  gated: 'text-fg-subtle',
};

/**
 * Um anexo com cara de folha de papel: a folha branca quando tem arquivo; a moldura tracejada com o
 * "+" quando falta. É um botão só (quem usa decide se abre o arquivo ou o seletor). Peça só do
 * visual novo.
 */
@Component({
  selector: 'app-attachment-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block min-w-0' },
  styles: `
    /* Papel é branco nos dois temas; a dobra e as linhas são o preto da marca, mais fraco. */
    .sheet {
      position: relative;
      width: 44%;
      aspect-ratio: 3 / 4;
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
    .ghost {
      width: 44%;
      aspect-ratio: 3 / 4;
      border-radius: 6px;
      border: 1.5px solid var(--color-edge-field);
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
        class="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-card transition-opacity"
        [class]="empty() ? 'border-2 border-dashed border-edge-field' : 'bg-fg/[0.07]'"
        [class.opacity-50]="state() === 'sending' || state() === 'gated'"
        aria-hidden="true"
      >
        @if (empty()) {
          <span class="ghost"></span>
          <span
            class="absolute flex size-11 items-center justify-center rounded-full bg-black text-white dark:bg-white dark:text-black"
          >
            <app-icon name="plus" [size]="20" />
          </span>
        } @else {
          <span class="sheet"><span [class]="photo() ? 'photo' : 'lines'"></span></span>
        }
      </span>
      <span class="mt-2 block text-base leading-snug font-medium text-fg break-words">{{
        label()
      }}</span>
      <span class="block truncate text-sm" [class]="noteClass()" data-testid="attachment-note">{{
        note()
      }}</span>
      @if (hint()) {
        <span class="mt-0.5 block text-sm text-fg-subtle break-words">{{ hint() }}</span>
      }
    </button>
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
  readonly photo = input(false);
  readonly ariaLabel = input.required<string>();
  readonly disabled = input(false);
  readonly pressed = output<void>();

  protected readonly empty = computed(
    () => this.state() === 'missing' || this.state() === 'optional',
  );
  protected readonly noteClass = computed(() => NOTE[this.state()]);
}
