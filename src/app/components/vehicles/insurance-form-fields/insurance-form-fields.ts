import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AbstractControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { FieldBox } from '../../form-field/field-box';
import { FieldControl, FormField } from '../../form-field/form-field';
import { FormDate } from '../../form-field/form-date';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import {
  INSURANCE_COVERAGE_OPTIONS,
  INSURANCE_PAYMENT_METHOD_OPTIONS,
} from '../../../utils/status-maps';

export type InsuranceFormSection = 'policy' | 'values' | 'dates' | 'notes';

/**
 * Campos da apólice de seguro, reaproveitados pelo cadastro dentro do
 * formulário de veículo e pela tela de edição da apólice.
 *
 * O prêmio e a franquia são digitados como TEXTO pt-BR com máscara de milhar; a
 * conversão para centavos (contrato da API) continua sendo do formulário
 * consumidor, via `ptBrMoneyCents`. Franquia vazia é `null`.
 */
@Component({
  selector: 'app-insurance-form-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl, FormDate, FieldBox],
  // As colunas seguem a largura do cartão: na tela do veículo ele divide a linha com o Resumo.
  host: { class: 'next:block next:@container' },
  templateUrl: './insurance-form-fields.html',
})
export class InsuranceFormFields {
  readonly formGroup = input.required<FormGroup>();
  /** Só os campos de um cartão, na tela que separa a apólice em cartões. `null` = todos. */
  readonly section = input<InsuranceFormSection | null>(null);

  protected readonly coverageOptions = INSURANCE_COVERAGE_OPTIONS;
  protected readonly paymentMethodOptions = INSURANCE_PAYMENT_METHOD_OPTIONS;

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly insurerMessages: Readonly<Record<string, string>> = {
    required: 'Informe a seguradora.',
  };
  protected readonly policyNumberMessages: Readonly<Record<string, string>> = {
    required: 'Informe o número da apólice.',
  };
  protected readonly coverageMessages: Readonly<Record<string, string>> = {
    required: 'Selecione o tipo de cobertura.',
  };
  protected readonly premiumMessages: Readonly<Record<string, string>> = {
    required: 'Informe o valor do prêmio.',
    min: 'Informe o valor do prêmio.',
    moneyFormat: 'Informe um valor válido (ex.: 1.500,00).',
  };
  protected readonly deductibleMessages: Readonly<Record<string, string>> = {
    moneyFormat: 'Informe um valor válido (ex.: 2.000,00).',
  };
  protected readonly startDateMessages: Readonly<Record<string, string>> = {
    required: 'Informe o início da vigência.',
  };
  protected readonly endDateMessages: Readonly<Record<string, string>> = {
    required: 'Informe o fim da vigência.',
  };

  protected shows(section: InsuranceFormSection): boolean {
    return (this.section() ?? section) === section;
  }

  protected control(name: string): AbstractControl | null {
    return this.formGroup().get(name);
  }

  /**
   * Máscara de milhar DURANTE a digitação (FIX-0261), no mesmo padrão do
   * diálogo de venda. O controle guarda TEXTO pt-BR; a conversão para centavos
   * continua sendo do formulário consumidor, agora com `ptBrMoneyCents`.
   */
  protected onMoneyInput(event: Event, name: string): void {
    applyPtBrMoneyMaskToControl(event, this.control(name));
  }

  /** Erro de grupo: só aparece depois que o usuário mexeu em alguma das datas. */
  protected hasDateRangeError(): boolean {
    const group = this.formGroup();
    const start = group.get('startDate');
    const end = group.get('endDate');
    return (
      group.hasError('insuranceDateRange') && (start?.touched === true || end?.touched === true)
    );
  }
}
