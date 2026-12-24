import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { DockCreate, DockStore, offerDockAction } from '../../core/dock/dock.store';
import { Button } from '../../core/button/button';
import { Icon } from '../../core/icon/icon';

/**
 * The one orange action of a list ("Novo veículo"), in the page layout's `pageActions` slot:
 * `<app-list-create pageActions link="/veiculos/novo" label="Novo veículo" />`.
 *
 * Below `lg` the shell's bottom bar has the same action under the thumb, and this one steps aside
 * (`appDockCreate`); without the bar it stays, so the action never disappears. In the list of one
 * vehicle the bar has the way back, and this action goes beside it.
 */
@Component({
  selector: 'app-list-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  hostDirectives: [DockCreate],
  host: { class: 'block shrink-0', '[class.hidden]': 'inDetail()' },
  template: `
    <a appButton [routerLink]="link()" [attr.aria-label]="label()"><app-icon name="plus" /> {{ short() }}</a>
  `,
})
export class ListCreate {
  readonly link = input.required<string>();
  readonly label = input.required<string>();
  /** Only "Novo" is drawn: the page title already says of what. The full label is the spoken name. */
  protected readonly short = computed(() => this.label().split(' ', 1)[0]);

  private readonly dock = inject(DockStore);
  protected readonly inDetail = computed(() => this.dock.head() === 'detail');

  constructor() {
    const router = inject(Router);
    offerDockAction(
      () => this.label(),
      () => this.inDetail(),
      () => void router.navigateByUrl(this.link()),
      'plus',
    );
  }
}
