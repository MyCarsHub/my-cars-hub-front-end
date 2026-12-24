import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';

import { Icon } from '../icon/icon';
import { IconName } from '../icon/icon-set';

/**
 * Uma das ações redondas do topo de um menu com capa (`cover` do `app-actions-menu`): até quatro,
 * antes dos itens. O texto é o nome dela. `main` é a laranja, uma por menu.
 *
 *   <a menuRound="file" routerLink="/contrato">Contrato</a>
 */
@Component({
  selector: 'a[menuRound], button[menuRound]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    role: 'menuitem',
    'data-round': '',
    class:
      'press grid justify-items-center content-start gap-1.75 text-center text-sm/4.5 text-white',
  },
  template: `
    <span
      class="grid size-13.5 place-items-center rounded-full md:size-12"
      [class]="main() ? 'bg-primary-500' : 'bg-white/14'"
      ><app-icon [name]="icon()" [size]="24"
    /></span>
    <ng-content />
  `,
})
export class MenuRound {
  readonly icon = input.required<IconName>({ alias: 'menuRound' });
  readonly main = input(false, { transform: booleanAttribute });
}
