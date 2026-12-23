import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { UiNext } from '../../services/ui-next.service';
import { Icon } from '../core/icon/icon';
import type { IconName } from '../core/icon/icon-set';

/**
 * O ícone de um item de menu: o SVG de hoje ou, no visual novo, o do jogo do app. Fica num `span` de
 * quem usa, que manda na cor e no tamanho da caixa.
 */
@Component({
  selector: 'span[appNavIcon]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @if (nextGlyph(); as name) {
      <app-icon [name]="name" />
    } @else {
      <span class="contents" [innerHTML]="svg()"></span>
    }
  `,
})
export class NavIcon {
  readonly item = input.required<{ icon: string; glyph?: IconName }>({ alias: 'appNavIcon' });

  private readonly next = inject(UiNext).on;
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly nextGlyph = computed(() => (this.next() ? this.item().glyph : undefined));
  /** Confiável: o SVG é sempre uma constante do código, nunca dado. */
  protected readonly svg = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.item().icon),
  );
}
