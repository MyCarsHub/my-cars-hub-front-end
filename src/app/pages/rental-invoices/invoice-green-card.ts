import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { InvoicePaper } from './invoice-paper';

/** O cartão verde de "resolvido": nota anotada, mês sem nada a emitir, planilha pronta. */
@Component({
  selector: 'app-invoice-green-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InvoicePaper],
  host: { class: 'block overflow-hidden rounded-card bg-emerald-700 text-white' },
  template: `
    <div class="flex min-h-36 items-center gap-4 px-5 py-5.5">
      <div class="min-w-0 flex-1">
        <h2 class="text-2xl font-medium tracking-tight text-balance">{{ heading() }}</h2>
        <p class="mt-1.5 text-base/5.5 whitespace-pre-line text-pretty">{{ text() }}</p>
      </div>
      <app-invoice-paper ring="green" [small]="true" />
    </div>
  `,
})
export class InvoiceGreenCard {
  readonly heading = input.required<string>();
  readonly text = input.required<string>();
}
