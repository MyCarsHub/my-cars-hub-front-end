import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ICON_SET, type IconDrawing, type IconName } from './icon-set';

/** 16 no rótulo, 20 em linha, 24 em botão, 28 em destaque, 40 no desenho principal da tela. */
export type IconSize = 16 | 20 | 24 | 28 | 40;

/**
 * O ícone do app: `<app-icon name="car" />`. A cor é a do texto (`currentColor`), e o segundo tom é
 * ela mesma mais fraca, então o desenho serve no cartão, no branco e nos cartões laranja, verde e azul.
 *
 * Decorativo por padrão: o texto ao lado já diz o que é. Sozinho num lugar que precisa ser lido,
 * passe `label`. Num botão só de ícone, o `aria-label` é do BOTÃO, não daqui.
 */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0',
    '[attr.role]': "label() ? 'img' : null",
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
  template: `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      [attr.width]="size()"
      [attr.height]="size()"
    >
      @if (drawing()[1]; as soft) {
        <path [attr.d]="soft" opacity=".42" />
      }
      <path [attr.d]="drawing()[0]" />
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input<IconSize>(20);
  /** Nome acessível, só quando nenhum texto por perto diz o que o ícone diz. */
  readonly label = input<string>();

  protected readonly drawing = computed<IconDrawing>(() => ICON_SET[this.name()]);
}
