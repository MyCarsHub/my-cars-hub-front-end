import { ChangeDetectionStrategy, Component, Injector, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { CepService } from '../../services/cep.service';
import { BR_UFS } from '../../utils/br-ufs';
import { onCepAutofillInput } from '../../utils/cep-autofill';
import { FieldControl, FormField } from '../form-field/form-field';

/** Os sete campos de endereço, todos texto; quem monta o grupo decide o que é obrigatório. */
export type AddressFormGroup = FormGroup<{
  cep: FormControl<string>;
  street: FormControl<string>;
  number: FormControl<string>;
  complement: FormControl<string>;
  district: FormControl<string>;
  city: FormControl<string>;
  uf: FormControl<string>;
}>;

/** Grupo vazio, com o padrão de CEP; nenhum campo obrigatório (endereço opcional). */
export function addressFormGroup(): AddressFormGroup {
  const text = (max: number): FormControl<string> =>
    new FormControl('', { nonNullable: true, validators: [Validators.maxLength(max)] });
  return new FormGroup({
    cep: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^\d{5}-?\d{3}$/)],
    }),
    street: text(200),
    number: text(20),
    complement: text(100),
    district: text(100),
    city: text(120),
    uf: text(2),
  });
}

const INPUT =
  'w-full text-base bg-surface-muted border rounded-xl px-4 py-3 text-fg-body ' +
  'focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors';

/**
 * Bloco de endereço com a busca do CEP (ViaCEP via `CepService`): ao completar os 8 dígitos,
 * rua, bairro, cidade e UF se preenchem; o que o CEP não traz fica como a pessoa deixou. Mesmo
 * comportamento dos formulários do motorista (`utils/cep-autofill.ts`), em um componente só.
 */
@Component({
  selector: 'app-address-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl],
  host: { class: 'block' },
  template: `
    <div class="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-6" [formGroup]="group()">
      <app-form-field
        class="md:col-span-2"
        label="CEP"
        [controlId]="idPrefix() + '-cep'"
        [hint]="cepLoading() ? 'Buscando endereço…' : 'Preenche rua, bairro e cidade.'"
        [control]="group().controls.cep"
        [messages]="cepMessages"
      >
        <input appFieldControl type="text" inputmode="numeric" autocomplete="postal-code"
          formControlName="cep" placeholder="00000-000" maxlength="9" data-address-cep
          (input)="onCepInput($event)" [class]="inputClass + ' tabular-nums'" />
      </app-form-field>

      <app-form-field class="md:col-span-4" label="Rua" [controlId]="idPrefix() + '-street'"
        [control]="group().controls.street">
        <input appFieldControl type="text" autocomplete="address-line1" maxlength="200"
          formControlName="street" placeholder="Rua das Flores" data-address-street [class]="inputClass" />
      </app-form-field>

      <app-form-field class="md:col-span-2" label="Número" [controlId]="idPrefix() + '-number'"
        [control]="group().controls.number">
        <input appFieldControl type="text" inputmode="numeric" autocomplete="off" maxlength="20"
          formControlName="number" placeholder="123" data-address-number [class]="inputClass" />
      </app-form-field>

      <app-form-field class="md:col-span-4" label="Complemento" [controlId]="idPrefix() + '-complement'"
        [control]="group().controls.complement">
        <input appFieldControl type="text" autocomplete="address-line2" maxlength="100"
          formControlName="complement" placeholder="Apto 4, bloco B" data-address-complement [class]="inputClass" />
      </app-form-field>

      <app-form-field class="md:col-span-3" label="Bairro" [controlId]="idPrefix() + '-district'"
        [control]="group().controls.district">
        <input appFieldControl type="text" autocomplete="off" maxlength="100"
          formControlName="district" placeholder="Centro" data-address-district [class]="inputClass" />
      </app-form-field>

      <app-form-field class="md:col-span-2" label="Cidade" [controlId]="idPrefix() + '-city'"
        [control]="group().controls.city">
        <input appFieldControl type="text" autocomplete="address-level2" maxlength="120"
          formControlName="city" placeholder="São Paulo" data-address-city [class]="inputClass" />
      </app-form-field>

      <app-form-field label="UF" [controlId]="idPrefix() + '-uf'" [control]="group().controls.uf">
        <select appFieldControl formControlName="uf" data-address-uf [class]="inputClass">
          <option value="">—</option>
          @for (uf of ufs; track uf) {
            <option [value]="uf">{{ uf }}</option>
          }
        </select>
      </app-form-field>
    </div>
  `,
})
export class AddressFields {
  /**
   * `CepService` é pedido só no primeiro dígito, não na criação: o bloco não passa a exigir
   * `HttpClient` de cada formulário (e spec) que o monta.
   */
  private readonly injector = inject(Injector);

  readonly group = input.required<AddressFormGroup>();
  /** Prefixo dos ids (`owner-address-cep`...), para dois blocos na mesma tela não colidirem. */
  readonly idPrefix = input('address');

  protected readonly ufs = BR_UFS;
  protected readonly inputClass = INPUT;
  protected readonly cepLoading = signal(false);
  protected readonly cepMessages = { pattern: 'CEP inválido (00000-000).' };

  protected onCepInput(event: Event): void {
    onCepAutofillInput(event, this.group(), this.injector.get(CepService), this.cepLoading);
  }
}
