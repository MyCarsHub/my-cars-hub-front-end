import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { FormGroup } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { PageCard } from '../../../../components/core/page-card/page-card';
import { FinancingFormFields } from '../../../../components/vehicles/financing-form-fields/financing-form-fields';
import { InsuranceFormFields } from '../../../../components/vehicles/insurance-form-fields/insurance-form-fields';
import { IpvaInstallmentsFields } from '../../../../components/vehicles/ipva-installments-fields/ipva-installments-fields';
import type {
  IpvaExistingSummary,
  IpvaSeriesGroup,
} from '../../../../components/vehicles/ipva-installments-fields/ipva-series';
import { BrlPipe, formatBrl } from '../../../../pipes/brl.pipe';
import { UiNext } from '../../../../services/ui-next.service';
import type { Financing } from '../../../../types/vehicle.types';
import { fullDate } from '../../../../utils/fine-display';
import { ExtraRow } from './extra-row';

/**
 * IPVA, financiamento e seguro do cadastro e da edição do veículo: o que já existe (resumo e link)
 * e o que se pode acrescentar. Saiu de `vehicle-form.html`; os grupos, a validação e o envio
 * continuam no formulário, aqui só há a tela e o gesto de abrir ou desistir.
 *
 * Hoje são três cartões; no visual novo, um cartão com uma linha para cada um.
 */
@Component({
  selector: 'app-vehicle-extra-blocks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrlPipe,
    ExtraRow,
    FinancingFormFields,
    InsuranceFormFields,
    IpvaInstallmentsFields,
    NgTemplateOutlet,
    PageCard,
    RouterLink,
  ],
  host: { class: 'block space-y-4 sm:space-y-6' },
  templateUrl: './vehicle-extra-blocks.html',
})
export class VehicleExtraBlocks {
  readonly vehicleId = input<string | null>(null);
  /** Veículo vendido: nada se acrescenta, e o porquê. */
  readonly locked = input(false);
  readonly lockReason = input<string | null>(null);

  readonly ipvaSeries = input.required<IpvaSeriesGroup>();
  readonly ipvaRequired = input(true);
  readonly ipvaExisting = input<IpvaExistingSummary | null>(null);
  readonly showIpva = input(false);
  readonly financingForm = input.required<FormGroup>();
  readonly existingFinancing = input<Financing | null>(null);
  readonly showFinancing = input(false);
  readonly insuranceForm = input.required<FormGroup>();
  readonly showInsurance = input(false);

  readonly ipvaToggled = output<void>();
  readonly financingToggled = output<void>();
  readonly insuranceToggled = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly dateLabel = fullDate;

  /** "48 parcelas de R$ 1.500,00. Contrato de 10/03/2026": o que o cartão de hoje mostra. */
  protected readonly financingLine = computed(() => {
    const fin = this.existingFinancing();
    if (!fin) return '';
    const value = fin.installmentAmount ? ` de ${formatBrl(fin.installmentAmount)}` : '';
    const count = fin.installments
      ? `${fin.installments} ${fin.installments === 1 ? 'parcela' : 'parcelas'}${value}. `
      : '';
    return `${count}Contrato de ${fullDate(fin.contractDate)}`;
  });
}
