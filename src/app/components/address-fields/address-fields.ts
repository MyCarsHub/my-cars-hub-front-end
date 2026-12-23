import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { CepService } from '../../services/cep.service';
import { BR_UFS } from '../../utils/br-ufs';
import { onCepAutofillInput } from '../../utils/cep-autofill';
import { UiNext } from '../../services/ui-next.service';
import { FieldBox } from '../form-field/field-box';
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

type Messages = Readonly<Record<string, string>>;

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
  imports: [NgTemplateOutlet, ReactiveFormsModule, FormField, FieldControl, FieldBox],
  host: { class: 'block next:@container' },
  template: `
    <!-- Cada campo é escrito uma vez; os dois visuais só mudam a ordem e a largura. -->
    @if (next()) {
      <div class="grid gap-5 @lg:grid-cols-6">
        <ng-container [ngTemplateOutlet]="cep" />
        <ng-container [ngTemplateOutlet]="number" />
        <ng-container [ngTemplateOutlet]="complement" />
        <ng-container [ngTemplateOutlet]="street" />
        <ng-container [ngTemplateOutlet]="district" />
        <ng-container [ngTemplateOutlet]="city" />
        <ng-container [ngTemplateOutlet]="state" />
      </div>
    } @else {
      <div class="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-6">
        <ng-container [ngTemplateOutlet]="cep" />
        <ng-container [ngTemplateOutlet]="street" />
        <ng-container [ngTemplateOutlet]="number" />
        <ng-container [ngTemplateOutlet]="complement" />
        <ng-container [ngTemplateOutlet]="district" />
        <ng-container [ngTemplateOutlet]="city" />
        <ng-container [ngTemplateOutlet]="state" />
      </div>
    }

    <ng-template #cep>
      <app-form-field
        [class]="next() ? '@lg:col-span-2' : 'md:col-span-2'"
        label="CEP"
        [required]="required()"
        [controlId]="idPrefix() + '-cep'"
        [hint]="cepLoading() ? 'Buscando endereço…' : 'Preenche rua, bairro e cidade.'"
        [control]="group().controls.cep"
        [messages]="texts().cep"
      >
        <input appFieldControl type="text" inputmode="numeric" autocomplete="postal-code"
          [formControl]="group().controls.cep" placeholder="00000-000" maxlength="9" data-address-cep
          (input)="onCepInput($event)" [class]="inputClass + ' tabular-nums'" />
      </app-form-field>
    </ng-template>

    <ng-template #street>
      <app-form-field [class]="next() ? '@lg:col-span-3' : 'md:col-span-4'" label="Rua" [controlId]="idPrefix() + '-street'"
        [required]="required()" [control]="group().controls.street" [messages]="texts().street">
        <input appFieldControl type="text" autocomplete="address-line1" maxlength="200"
          [formControl]="group().controls.street" [placeholder]="next() ? 'Rua, avenida' : 'Rua das Flores'" data-address-street [class]="inputClass" />
      </app-form-field>
    </ng-template>

    <ng-template #number>
      <app-form-field [class]="next() ? '@lg:col-span-2' : 'md:col-span-2'" label="Número" [controlId]="idPrefix() + '-number'"
        [control]="group().controls.number">
        <input appFieldControl type="text" inputmode="numeric" autocomplete="off" maxlength="20"
          [formControl]="group().controls.number" [placeholder]="next() ? 'Ex.: 100' : '123'" data-address-number [class]="inputClass" />
      </app-form-field>
    </ng-template>

    <ng-template #complement>
      <app-form-field [class]="next() ? '@lg:col-span-2' : 'md:col-span-4'" label="Complemento" [controlId]="idPrefix() + '-complement'"
        [control]="group().controls.complement">
        <input appFieldControl type="text" autocomplete="address-line2" maxlength="100"
          [formControl]="group().controls.complement" [placeholder]="next() ? 'Ex.: apto 12' : 'Apto 4, bloco B'" data-address-complement [class]="inputClass" />
      </app-form-field>
    </ng-template>

    <ng-template #district>
      <app-form-field [class]="next() ? '@lg:col-span-3' : 'md:col-span-3'" label="Bairro" [controlId]="idPrefix() + '-district'"
        [required]="required()" [control]="group().controls.district" [messages]="texts().district">
        <input appFieldControl type="text" autocomplete="off" maxlength="100"
          [formControl]="group().controls.district" [placeholder]="next() ? 'Bairro' : 'Centro'" data-address-district [class]="inputClass" />
      </app-form-field>
    </ng-template>

    <ng-template #city>
      <app-form-field [class]="next() ? '@lg:col-span-3' : 'md:col-span-2'" label="Cidade" [controlId]="idPrefix() + '-city'"
        [required]="required()" [control]="group().controls.city" [messages]="texts().city">
        <input appFieldControl type="text" autocomplete="address-level2" maxlength="120"
          [formControl]="group().controls.city" [placeholder]="next() ? 'Cidade' : 'São Paulo'" data-address-city [class]="inputClass" />
      </app-form-field>
    </ng-template>

    <ng-template #state>
      <app-form-field [class]="next() ? '@lg:col-span-3' : ''" label="UF" [controlId]="idPrefix() + '-uf'"
        [required]="required()" [control]="group().controls.uf" [messages]="texts().uf">
        <app-field-box select>
          <select appFieldControl [formControl]="group().controls.uf" data-address-uf [class]="selectClass">
            <option value="">{{ next() ? 'Escolha' : '—' }}</option>
            @for (uf of ufs; track uf) {
              <option [value]="uf">{{ uf }}</option>
            }
          </select>
        </app-field-box>
      </app-form-field>
    </ng-template>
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
  /** Marca com `*` os campos que quem monta exige: todos menos número e complemento. */
  readonly required = input(false);
  /** O texto dos erros, de quem exige algum campo: `{ street: { required: 'Informe a rua.' } }`. */
  readonly messages = input<Partial<Record<'cep' | 'street' | 'district' | 'city' | 'uf', Messages>>>({});

  protected readonly next = inject(UiNext).on;

  protected readonly ufs = BR_UFS;
  protected readonly inputClass = INPUT;
  /** Sem escolha, o "Escolha" tem o cinza de um exemplo. */
  protected readonly selectClass = `${INPUT} next:has-[option[value='']:checked]:text-fg-subtle`;
  protected readonly cepLoading = signal(false);
  protected readonly texts = computed(() => {
    const none: Messages = {};
    const base = { street: none, district: none, city: none, uf: none };
    return { ...base, cep: { pattern: 'CEP inválido (00000-000).' } as Messages, ...this.messages() };
  });

  protected onCepInput(event: Event): void {
    onCepAutofillInput(event, this.group(), this.injector.get(CepService), this.cepLoading);
  }
}
