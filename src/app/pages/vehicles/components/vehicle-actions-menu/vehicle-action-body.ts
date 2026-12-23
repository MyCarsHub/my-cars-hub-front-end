import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Icon } from '../../../../components/core/icon/icon';
import type { IconName } from '../../../../components/core/icon/icon-set';
import { UiNext } from '../../../../services/ui-next.service';

/**
 * O miolo de um item do menu do veículo: ícone (só no visual novo), nome e, no item travado, o
 * motivo embaixo. O botão ou o link em volta é de quem usa; aqui a caixa não existe (`contents`).
 */
@Component({
  selector: 'app-vehicle-action-body',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'contents' },
  template: `
    @if (next()) {
      <app-icon [name]="glyph()" [size]="24" />
    }
    <span class="contents next:block next:min-w-0"
      ><span data-label [class]="danger() ? 'text-rose-700 dark:text-rose-300' : 'text-fg'">{{
        label()
      }}</span>
      @if (hint(); as why) {
        <small class="text-xs next:block next:text-sm text-fg-muted">{{ why }}</small>
      }
    </span>
  `,
})
export class VehicleActionBody {
  readonly glyph = input.required<IconName>();
  readonly label = input.required<string>();
  /** Por que o item não responde; `null` com o item livre. */
  readonly hint = input<string | null>(null);
  readonly danger = input(false);

  protected readonly next = inject(UiNext).on;
}
