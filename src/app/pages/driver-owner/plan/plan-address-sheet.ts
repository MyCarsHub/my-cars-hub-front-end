import { ChangeDetectionStrategy, Component, inject, input, output, viewChild } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';

import { AddressFields } from '../../../components/address-fields/address-fields';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import type { DriverPlanAddress } from '../../../types/driver-plan.types';

/** The address of the invoice, asked once and only from who has none yet. */
@Component({
  selector: 'app-plan-address-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AddressFields, AlertBanner, BottomSheet, Button],
  template: `
    <app-bottom-sheet
      title="Seu endereço"
      subtitle="Vai na nota do plano. Depois você segue para o pagamento."
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <form id="plan-address-form" novalidate class="grid gap-4" (submit)="$event.preventDefault(); send()">
        @if (failure(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <app-address-fields idPrefix="plan" [group]="form" [required]="true" [messages]="messages" />
      </form>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        <button type="button" appButton="neutral" full class="max-md:hidden!" (click)="sheet().requestClose()">
          Cancelar
        </button>
        <button type="submit" form="plan-address-form" appButton full data-address-send [phase]="busy() ? 'busy' : 'idle'">
          Ir para o pagamento
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class PlanAddressSheet {
  readonly busy = input(false);
  readonly failure = input<string | null>(null);
  readonly sent = output<DriverPlanAddress>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    cep: ['', [Validators.required, Validators.pattern(/^\d{5}-?\d{3}$/)]],
    street: ['', Validators.required],
    number: [''],
    complement: [''],
    district: ['', Validators.required],
    city: ['', Validators.required],
    uf: ['', Validators.required],
  });
  protected readonly messages = {
    cep: { required: 'Informe o CEP.', pattern: 'CEP inválido (00000-000).' },
    street: { required: 'Informe a rua.' },
    district: { required: 'Informe o bairro.' },
    city: { required: 'Informe a cidade.' },
    uf: { required: 'Escolha o estado.' },
  };

  protected send(): void {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.sent.emit({
      cep: value.cep.replace(/\D/g, ''),
      street: value.street.trim(),
      number: value.number.trim() || null,
      complement: value.complement.trim() || null,
      district: value.district.trim(),
      city: value.city.trim(),
      uf: value.uf,
    });
  }
}
