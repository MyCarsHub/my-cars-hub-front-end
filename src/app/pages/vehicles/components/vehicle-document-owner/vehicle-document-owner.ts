import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { FormControl } from '@angular/forms';

import { OptionGroup, type OptionCard } from '../../../../components/option-group/option-group';
import { VehicleOwnerPicker } from '../../../../components/vehicle-owner-picker/vehicle-owner-picker';
import { UiNext } from '../../../../services/ui-next.service';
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
 * Hoje: cartões de rádio com borda e anel laranja, empilhados no celular. Visual novo: o
 * `app-option-group`, em verde. Vendido: `form.disable()` não alcança estes rádios, por isso o
 * `disabled` explícito.
 */
@Component({
  selector: 'app-vehicle-document-owner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup, VehicleOwnerPicker],
  host: {
    class: 'block',
    // Visual novo: a grade responde ao cartão, não à janela, então a linha inteira é a dela.
    '[class]': "next() ? 'col-span-full' : 'md:col-span-2'",
    'data-document-owner': '',
  },
  template: `
    @if (next()) {
      <app-option-group
        label="Em nome de quem está o documento?"
        testId="document-owner"
        [options]="options()"
        [value]="[choice()]"
        (valueChange)="chosen.emit($event[0])"
      />
    } @else {
      <fieldset>
        <legend class="block text-sm font-medium text-fg-soft mb-1.5">
          Em nome de quem está o documento do carro?
        </legend>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
          @for (opt of options(); track opt.value) {
            @let selected = choice() === opt.value;
            <label
              [attr.data-owner-option]="opt.value"
              class="flex items-center gap-3 min-h-[50px] px-4 py-3 rounded-xl border bg-surface-muted
                     text-fg-body cursor-pointer transition-colors
                     has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-600
                     has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
              [class]="
                selected ? 'border-primary-500 ring-1 ring-primary-500' : 'border-edge-field'
              "
            >
              <input
                type="radio"
                class="sr-only"
                name="veiculo-document-owner"
                [value]="opt.value"
                [checked]="selected"
                [disabled]="disabled()"
                (change)="chosen.emit(opt.value)"
              />
              <span
                aria-hidden="true"
                class="grid place-items-center size-5 shrink-0 rounded-full border-2"
                [class]="selected ? 'border-primary-500' : 'border-edge-field'"
              >
                @if (selected) {
                  <span class="block size-2.5 rounded-full bg-primary-500"></span>
                }
              </span>
              <span class="min-w-0">
                <span class="block text-base">{{ opt.label }}</span>
                <span class="block text-[13px] text-fg-subtle mt-0.5">{{ opt.hint }}</span> <!-- gate-ok: fe-loose-font-size linha movida de vehicle-form.html, visual de hoje sem diferenca -->
              </span>
            </label>
          }
        </div>
      </fieldset>
    }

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

  protected readonly next = inject(UiNext).on;
  protected readonly options = computed(() =>
    ownerOptions(this.companyName(), this.companyDocumentType()).map((option) => ({
      ...option,
      disabled: this.disabled(),
    })),
  );
}
