import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { FormControl } from '@angular/forms';

import { OptionGroup, type OptionCard } from '../../../../components/option-group/option-group';
import { VehicleOwnerPicker } from '../../../../components/vehicle-owner-picker/vehicle-owner-picker';
import type { OwnerDocumentType } from '../../../../types/vehicle.types';

/** Detran passo 1: as duas respostas de "Em nome de quem está o documento do carro?". */
export type DocumentOwnerChoice = 'COMPANY' | 'THIRD_PARTY';

/** As duas opções do canvas; a primeira diz de quem é o documento usado. */
function ownerOptions(companyName: string, documentType: string | null): OptionCard[] {
  const name = companyName.trim();
  // Sem tipo informado, o texto não arrisca "CNPJ" para uma locadora que pode ser CPF.
  const doc =
    documentType === 'CPF' || documentType === 'CNPJ' ? `o ${documentType}` : 'o documento';
  return [
    {
      value: 'COMPANY',
      label: 'Da minha empresa',
      hint: name ? `Usa ${doc} da ${name}` : 'Usa o documento da sua empresa',
    },
    {
      value: 'THIRD_PARTY',
      label: 'De outra pessoa ou empresa',
      hint: 'Escolha o proprietário cadastrado',
    },
  ];
}

/**
 * De quem é o documento do carro: a empresa, ou um proprietário cadastrado (o
 * `app-vehicle-owner-picker`). Saiu de `vehicle-form.html`; o formulário continua dono dos
 * controles e decide o que a escolha muda.
 *
 * Vendido: `form.disable()` não alcança estes rádios, por isso o `disabled` explícito.
 */
@Component({
  selector: 'app-vehicle-document-owner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup, VehicleOwnerPicker],
  host: {
    // A grade responde ao cartão, não à janela, então a linha inteira é a dela.
    class: 'block col-span-full',
    'data-document-owner': '',
  },
  template: `
    <app-option-group
      label="Em nome de quem está o documento?"
      testId="document-owner"
      [options]="options()"
      [value]="[choice()]"
      (valueChange)="chosen.emit($event[0])"
    />

    @if (choice() === 'THIRD_PARTY') {
      <app-vehicle-owner-picker
        [control]="owner()"
        [documentType]="documentType()"
        [legacyMasked]="legacyMasked()"
        [storedOwnerId]="storedOwnerId()"
        [storedDocumentType]="storedDocumentType()"
        [disabled]="disabled()"
        (nameChange)="nameChange.emit($event)"
      />
    }
  `,
})
export class VehicleDocumentOwner {
  readonly choice = input.required<DocumentOwnerChoice>();
  readonly companyName = input('');
  readonly companyDocumentType = input<string | null>(null);
  readonly owner = input.required<FormControl<string>>();
  readonly documentType = input.required<FormControl<OwnerDocumentType | ''>>();
  readonly legacyMasked = input<string | null>(null);
  readonly storedOwnerId = input('');
  readonly storedDocumentType = input<OwnerDocumentType | null>(null);
  readonly disabled = input(false);

  readonly chosen = output<string>();
  readonly nameChange = output<string>();

  protected readonly options = computed(() =>
    ownerOptions(this.companyName(), this.companyDocumentType()).map((option) => ({
      ...option,
      disabled: this.disabled(),
    })),
  );
}
