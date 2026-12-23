import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { UiNext } from '../../../../services/ui-next.service';

/**
 * Veículo VENDIDO (FIX-0250): o aviso que vem antes de tudo na edição e explica o formulário
 * travado, com a MESMA frase do detalhe. Saiu de `vehicle-form.html`; no visual novo é o
 * `app-alert-banner`. Uma coluna, e o texto quebra em vez de rolar para o lado.
 */
@Component({
  selector: 'app-vehicle-sold-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block' },
  template: `
    @if (next()) {
      <app-alert-banner variant="info" data-sold-notice>
        <p class="font-semibold">{{ reason() }}</p>
        <p class="font-normal">{{ detail }}</p>
      </app-alert-banner>
    } @else {
      <div
        class="rounded-xl border border-edge-strong bg-surface-muted p-4"
        role="status"
        data-sold-notice
      >
        <p class="text-sm font-semibold text-fg break-words">{{ reason() }}</p>
        <p class="mt-1 text-sm text-fg-muted break-words">{{ detail }}</p>
      </div>
    }
  `,
})
export class VehicleSoldNotice {
  readonly reason = input.required<string>();

  protected readonly next = inject(UiNext).on;
  protected readonly detail =
    'Os campos ficam somente para consulta e o salvamento está desabilitado. Para editar, abra o ' +
    'veículo e desfaça a venda.';
}
