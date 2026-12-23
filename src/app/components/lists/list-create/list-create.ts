import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../core/button/button';
import { Icon } from '../../core/icon/icon';

/**
 * The one orange action of a list ("Novo veículo"), in the page layout's `pageActions` slot:
 * `<app-list-create pageActions link="/veiculos/novo" label="Novo veículo" />`.
 *
 * Below `lg` the shell's bottom bar has the same action under the thumb. That bar publishes
 * `--dock-h` on `<html>` while it is on screen, and then this one steps aside; without the bar it
 * stays, so the action never disappears.
 */
@Component({
  selector: 'app-list-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  host: { class: "block shrink-0 max-lg:[html[style*='--dock-h']_&]:hidden" },
  template: `
    <a appButton [routerLink]="link()"><app-icon name="plus" /> {{ label() }}</a>
  `,
})
export class ListCreate {
  readonly link = input.required<string>();
  readonly label = input.required<string>();
}
