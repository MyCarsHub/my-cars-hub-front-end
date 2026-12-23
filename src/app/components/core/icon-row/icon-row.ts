import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon-set';
import { CHOICE_FILL } from '../selection-marker/selection-marker';

/**
 * Uma linha com o ícone num círculo, título, apoio e a ação à direita (projetada): "07/12 a 20/12,
 * Período do repasse, Mudar"; "Comprovante do Pix, Anexar". Peça só do visual novo.
 *
 * `done` pinta o círculo de verde (o arquivo já escolhido); `boxed` põe a linha numa caixa.
 */
@Component({
  selector: 'app-icon-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[class]': 'hostClass()' },
  template: `
    <span
      class="grid size-11 flex-none place-items-center overflow-hidden rounded-full transition-colors duration-change"
      [class]="circle()"
      aria-hidden="true"
    >
      @if (image(); as src) {
        <img [src]="src" alt="" class="size-full object-cover" />
      } @else {
        <app-icon [name]="icon()" [size]="20" />
      }
    </span>
    <span class="min-w-0 flex-1">
      <span class="block text-base text-fg tabular-nums wrap-anywhere">{{ title() }}</span>
      @if (detail(); as text) {
        <span class="block text-sm text-fg-muted text-pretty">{{ text }}</span>
      }
    </span>
    <ng-content />
  `,
})
export class IconRow {
  readonly icon = input.required<IconName>();
  readonly title = input.required<string>();
  readonly detail = input<string | null>(null);
  /** Miniatura no lugar do ícone (a foto que a pessoa acabou de escolher). */
  readonly image = input<string | null>(null);
  readonly done = input(false, { transform: booleanAttribute });
  /** Círculo âmbar: algo a conferir ("O Pix foi menor que o total"). */
  readonly warning = input(false, { transform: booleanAttribute });
  /** Círculo azul: só explica ("Confirme com seu contador"). */
  readonly info = input(false, { transform: booleanAttribute });
  /** Círculo rosa: não deu certo ("Não foi possível salvar agora"). */
  readonly failed = input(false, { transform: booleanAttribute });
  readonly boxed = input(false, { transform: booleanAttribute });

  protected readonly circle = computed(() => {
    if (this.done()) return 'bg-emerald-700 text-white';
    if (this.info()) return 'bg-brand-blue text-on-brand-blue';
    if (this.failed()) return 'bg-rose-700 text-white';
    return this.warning() ? 'bg-amber-300 text-black' : `${CHOICE_FILL} text-fg`;
  });
  protected readonly hostClass = computed(
    () =>
      'flex min-h-14 items-center gap-3 ' +
      (this.boxed() ? `rounded-inner p-2.5 ${CHOICE_FILL}` : ''),
  );
}
