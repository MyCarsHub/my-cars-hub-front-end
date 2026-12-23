import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { UiNext } from '../../services/ui-next.service';
import { RentalForm } from './rental-form';
import { RentalFormNext } from './rental-form-next/rental-form-next';

/**
 * O formulário do aluguel em `/alugueis/:id/editar` e, sem `CHARGES_FLEX`, em `/alugueis/novo`: o de
 * hoje ou o do visual novo, com a mesma regra por baixo (`RentalFormNext` estende `RentalForm`).
 *
 * A chave pode responder depois de a tela abrir. Quem já tocou no formulário fica com o que está
 * vendo: trocar de visual destruiria o que foi digitado. Outro aluguel no endereço é outra tela, e
 * o que ainda estava em voo para o anterior não chega nela.
 */
@Component({
  selector: 'app-rental-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RentalForm, RentalFormNext],
  host: {
    style: 'display: contents',
    '(pointerdown)': 'touched.set(true)',
    '(input)': 'touched.set(true)',
  },
  template: `
    @for (id of rental(); track id) {
      @if (next()) {
        <app-rental-form-next />
      } @else {
        <app-rental-form />
      }
    }
  `,
})
export class RentalFormPage {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  protected readonly rental = computed(() => [this.params()?.get('id') ?? '']);

  protected readonly touched = signal(false);
  protected readonly next = linkedSignal<boolean, boolean>({
    source: inject(UiNext).on,
    computation: (on, previous) => (previous && this.touched() ? previous.value : on),
  });
}
