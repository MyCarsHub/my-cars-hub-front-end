import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DockCreate } from '../../core/dock/dock.store';
import { Button } from '../../core/button/button';
import { Icon } from '../../core/icon/icon';

/**
 * The one orange action of a list ("Novo veículo"), in the page layout's `pageActions` slot:
 * `<app-list-create pageActions link="/veiculos/novo" label="Novo veículo" />`.
 *
 * Below `lg` the shell's bottom bar has the same action under the thumb, and this one steps aside
 * (`appDockCreate`); without the bar it stays, so the action never disappears.
 */
@Component({
  selector: 'app-list-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  hostDirectives: [DockCreate],
  host: { class: 'block shrink-0' },
  template: `
    <a appButton [routerLink]="link()"><app-icon name="plus" /> {{ label() }}</a>
  `,
})
export class ListCreate {
  readonly link = input.required<string>();
  readonly label = input.required<string>();
}
