import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { IconName } from '../../components/core/icon/icon-set';
import { InvoicePaper } from './invoice-paper';

/**
 * O cartão no lugar da lista: mês sem cobrança, erro, busca sem resultado, aba vazia. O estado
 * vazio de `app-data-list` tem uma frase só; aqui o desenho aprovado pede o papel, o título e o
 * que fazer.
 */
@Component({
  selector: 'app-invoice-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InvoicePaper],
  host: { class: 'block rounded-3xl bg-surface' },
  template: `
    <div class="grid justify-items-center gap-1.5 px-5 pb-9 pt-10 text-center">
      <app-invoice-paper class="mb-6" [badge]="badge()" [tone]="tone()" />
      <h2 class="text-xl font-semibold tracking-tight text-fg text-balance">{{ heading() }}</h2>
      <p class="max-w-90 text-base text-fg-muted text-pretty">{{ text() }}</p>
      <div class="mt-3.5 empty:hidden"><ng-content /></div>
    </div>
  `,
})
export class InvoiceState {
  readonly badge = input.required<IconName>();
  readonly tone = input<'green' | 'red' | 'neutral'>('neutral');
  readonly heading = input.required<string>();
  readonly text = input.required<string>();
}
