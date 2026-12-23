import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';

import { Button } from '../../../../components/core/button/button';
import { DockStore } from '../../../../components/core/dock/dock.store';
import { Icon } from '../../../../components/core/icon/icon';
import { IconName } from '../../../../components/core/icon/icon-set';

interface HeadAction {
  readonly label: string;
  readonly icon: IconName;
  readonly run: () => void;
}

/**
 * The actions beside the title of a rental, in the new look: one in orange (start a reserved one,
 * renew a running one) and "Concluir aluguel" in green. On a phone and on a tablet the bar at the
 * bottom shows the first of them, and the rest stays in the 3 dots of the page.
 */
@Component({
  selector: 'app-rental-head-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon],
  host: { class: 'flex items-center gap-2', '[class.hidden]': "dock.head() === 'detail'" },
  template: `
    @if (main(); as a) {
      <button
        type="button"
        appButton
        [phase]="busy() ? 'busy' : 'idle'"
        data-testid="head-main"
        (click)="a.run()"
      >
        <app-icon [name]="a.icon" [size]="20" />
        {{ a.label }}
      </button>
    }
    @if (canComplete()) {
      <button
        type="button"
        appButton="positive"
        data-testid="head-complete"
        (click)="complete.emit()"
      >
        <app-icon name="check" [size]="20" />
        Concluir aluguel
      </button>
    }
  `,
})
export class RentalHeadActions {
  readonly canActivate = input(false);
  readonly canRenew = input(false);
  readonly canComplete = input(false);
  /** The start was asked and the answer has not come back. */
  readonly busy = input(false);

  readonly activate = output<void>();
  readonly renew = output<void>();
  readonly complete = output<void>();

  protected readonly dock = inject(DockStore);

  protected readonly main = computed<HeadAction | null>(() => {
    if (this.canActivate()) {
      return { label: 'Marcar como ativo', icon: 'key', run: () => this.activate.emit() };
    }
    if (this.canRenew()) {
      return { label: 'Renovar aluguel', icon: 'calendar', run: () => this.renew.emit() };
    }
    return null;
  });

  constructor() {
    effect((onCleanup) => {
      const first: HeadAction | null =
        this.main() ??
        (this.canComplete()
          ? { label: 'Concluir aluguel', icon: 'check', run: () => this.complete.emit() }
          : null);
      if (!first) return;
      onCleanup(
        this.dock.take({
          label: () => (this.busy() ? 'Ativando…' : first.label),
          icon: () => first.icon,
          run: () => {
            if (!this.busy()) first.run();
          },
        }),
      );
    });
  }
}
