import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { DockStore } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import type { Fine } from '../../../types/fine.types';
import { fineHero } from './fine-board-model';
import type { FineNextAction } from './fine-detail-model';
import { fineRights } from '../fine-rights';
import { readerHero } from './fine-reader-view';

/**
 * O próximo passo da multa no visual novo. A ação mora no cartão a partir de `lg`; no celular e no
 * tablet ela é o botão da barra de baixo.
 */
@Component({
  selector: 'app-fine-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PaintedCard],
  host: { class: 'block' },
  template: `
    @let h = hero();
    <app-painted-card [tone]="h.tone" data-fine-hero>
      <div class="flex min-w-0 flex-col gap-1">
        <p class="text-sm">{{ h.label }}</p>
        <p class="text-xl font-medium text-pretty wrap-anywhere tabular-nums" data-hero-big>{{ h.big }}</p>
        <p class="text-base text-pretty tabular-nums" data-hero-line>{{ h.line }}</p>
      </div>
      @if (h.action; as action) {
        <button type="button" appButton="black" class="self-start max-lg:hidden!" [attr.data-next-action]="action"
          [attr.aria-haspopup]="action === 'open-charge' ? null : 'dialog'" (click)="act.emit(action)">
          <app-icon [name]="h.icon" [size]="20" /> {{ h.button }}
        </button>
      }
    </app-painted-card>
  `,
})
export class FineHero {
  readonly fine = input.required<Fine>();
  readonly driverName = input<string | null>(null);
  readonly today = input.required<string>();
  readonly act = output<FineNextAction>();

  private readonly can = fineRights();
  protected readonly hero = computed(() =>
    readerHero(this.fine(), fineHero(this.fine(), this.driverName(), this.today()), this.can),
  );

  constructor() {
    const dock = inject(DockStore);
    effect((onCleanup) => {
      const { action, button, icon } = this.hero();
      if (action) onCleanup(dock.take({ label: () => button, icon: () => icon, quiet: () => true, run: () => this.act.emit(action) }));
    });
  }
}
