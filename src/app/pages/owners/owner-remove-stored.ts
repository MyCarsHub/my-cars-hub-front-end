import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { switchMap } from 'rxjs';

import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import type { Owner, OwnerRequest } from '../../types/owner.types';
import { toAddressFormValue } from '../../utils/owner-address';

/** O que o cadastro não pede mais, mas pode estar gravado. */
export type OwnerStoredField = 'address' | 'administrator';

const COPY: Record<OwnerStoredField, { title: string; what: string; done: string; failed: string }> = {
  address: {
    title: 'Remover endereço',
    what: 'O endereço',
    done: 'Endereço removido.',
    failed: 'Não foi possível remover o endereço.',
  },
  administrator: {
    title: 'Remover administradora',
    what: 'O nome da administradora',
    done: 'Administradora removida.',
    failed: 'Não foi possível remover a administradora.',
  },
};

/** O cadastro como está gravado, sem o campo removido. O resto volta igual no envio. */
function without(owner: Owner, field: OwnerStoredField): OwnerRequest | null {
  if (!owner.phone || !owner.feeType || owner.feeValue == null || !owner.pixKeyMasked) return null;
  return {
    fullName: owner.fullName,
    // `null` mantém o documento e o Pix gravados: a tela só tem a máscara deles.
    cpf: null,
    cnpj: null,
    phone: owner.phone,
    email: owner.email,
    pixKey: null,
    feeType: owner.feeType,
    feeValue: owner.feeValue,
    payoutFrequency: owner.payoutFrequency ?? 'MONTHLY',
    consent: owner.consentAt != null,
    // Endereço: `null` mantém, todo em branco apaga. Administradora: `null` apaga.
    address: field === 'address' ? toAddressFormValue(null) : null,
    administratorName: field === 'administrator' ? null : owner.administratorName,
  };
}

/** "Remover" ao lado do endereço ou da administradora gravados, com confirmação. */
@Component({
  selector: 'app-owner-remove-stored',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog],
  host: { class: 'block' },
  template: `
    <button
      type="button"
      class="-mb-2 inline-flex min-h-11 items-center text-hint text-danger-fg focus-visible:outline-2"
      [attr.aria-label]="copy().title"
      [attr.data-owner-remove]="field()"
      (click)="open.set(true)"
    >
      Remover
    </button>
    <app-confirm-dialog
      [open]="open()"
      [title]="copy().title"
      [message]="
        copy().what + ' de ' + owner().fullName + ' sai do cadastro. Os outros dados continuam iguais.'
      "
      confirmLabel="Remover"
      variant="danger"
      [busy]="busy()"
      (confirmed)="remove()"
      (cancelled)="open.set(false)"
    />
  `,
})
export class OwnerRemoveStored {
  private readonly owners = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly owner = input.required<Owner>();
  readonly field = input.required<OwnerStoredField>();
  /** O proprietário como ficou gravado. */
  readonly removed = output<Owner>();

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly copy = computed(() => COPY[this.field()]);

  protected remove(): void {
    if (this.busy()) return;
    const { field, copy } = { field: this.field(), copy: this.copy() };
    this.busy.set(true);
    // Lê de novo antes de gravar: o que outra pessoa mudou enquanto a tela estava aberta não volta atrás.
    this.owners
      .get(this.owner().id)
      .pipe(
        switchMap(({ owner }) => {
          const body = without(owner, field);
          if (!body) throw new Error('incomplete');
          return this.owners.update(owner.id, body);
        }),
      )
      .subscribe({
        next: (owner) => {
          this.close();
          this.notifications.success(copy.done);
          this.removed.emit(owner);
        },
        error: (err: unknown) => {
          this.close();
          const incomplete = err instanceof Error && err.message === 'incomplete';
          this.notifications.error(
            incomplete
              ? 'Complete o telefone, a chave Pix e a taxa do proprietário antes de remover.'
              : this.apiErrors.messageFor(err, copy.failed),
          );
        },
      });
  }

  private close(): void {
    this.busy.set(false);
    this.open.set(false);
  }
}
