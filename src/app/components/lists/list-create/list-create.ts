import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { DockCreate, DockStore, offerDockAction } from '../../core/dock/dock.store';
import { Button } from '../../core/button/button';
import { Icon } from '../../core/icon/icon';
import type { IconName } from '../../core/icon/icon-set';

/**
 * The one orange action of a list ("Novo veículo"), in the page layout's `pageActions` slot:
 * `<app-list-create pageActions link="/veiculos/novo" label="Novo veículo" />`.
 *
 * Below `lg` the shell's bottom bar has the same action under the thumb, and this one steps aside
 * (`appDockCreate`); without the bar it stays, so the action never disappears. In the list of one
 * vehicle the bar has the way back, and this action goes beside it. The bar only knows links by
 * itself, so an action without one (`pressed`) is always offered to it.
 */
@Component({
  selector: 'app-list-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, RouterLink],
  hostDirectives: [DockCreate],
  host: { class: 'block shrink-0', '[class.hidden]': 'inBar()' },
  template: `
    @if (link(); as to) {
      <a [appButton]="tone()" [routerLink]="to" [attr.aria-label]="spoken()"><app-icon [name]="icon()" /> {{ short() }}</a>
    } @else {
      <button type="button" [appButton]="tone()" [attr.aria-label]="spoken()" (click)="pressed.emit()">
        <app-icon [name]="icon()" /> {{ short() }}
      </button>
    }
  `,
})
export class ListCreate {
  /** `null`: the action needs an answer first (which car?), and the page asks on `pressed`. */
  readonly link = input<string | null>(null);
  readonly label = input.required<string>();
  /** `neutral` while the orange action of the page is another one; the bar's round button follows. */
  readonly tone = input<'primary' | 'neutral'>('primary');
  /** What is written on the button when "Novo" does not say it ("Cadastrar à mão"). */
  readonly text = input<string | null>(null);
  /** The drawing of the button on the page; the round button of the bar is always the plus. */
  readonly icon = input<IconName>('plus');
  readonly pressed = output<void>();
  /** Only "Novo" is drawn: the page title already says of what. The full label is the spoken name. */
  protected readonly short = computed(() => this.text() ?? this.label().split(' ', 1)[0]);
  protected readonly spoken = computed(() => (this.text() ? null : this.label()));

  private readonly dock = inject(DockStore);
  private readonly offered = computed(
    () => this.dock.head() === 'detail' || !this.link() || this.tone() === 'neutral',
  );
  protected readonly inBar = computed(() => this.dock.visible() && this.offered());

  constructor() {
    const router = inject(Router);
    offerDockAction(
      () => this.label(),
      () => this.offered(),
      () => {
        const link = this.link();
        if (link) void router.navigateByUrl(link);
        else this.pressed.emit();
      },
      'plus',
      () => this.tone() === 'neutral',
    );
  }
}
