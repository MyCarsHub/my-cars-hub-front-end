import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';

/**
 * Veículo VENDIDO (FIX-0250): o aviso que vem antes de tudo na edição e explica o formulário
 * travado, com a MESMA frase do detalhe. Saiu de `vehicle-form.html`.
 */
@Component({
  selector: 'app-vehicle-sold-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block' },
  template: `
    <app-alert-banner variant="info" data-sold-notice>
      <p class="font-semibold">{{ reason() }}</p>
      <p class="font-normal">{{ detail }}</p>
    </app-alert-banner>
  `,
})
export class VehicleSoldNotice {
  readonly reason = input.required<string>();

  protected readonly detail =
    'Os campos ficam somente para consulta e o salvamento está desabilitado. Para editar, abra o ' +
    'veículo e desfaça a venda.';
}
