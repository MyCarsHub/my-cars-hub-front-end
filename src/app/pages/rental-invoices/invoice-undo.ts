import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { NotificationService } from '../../services/notification.service';
import { RentalInvoicesService } from '../../services/rental-invoices.service';
import type { RentalInvoiceItem } from '../../types/rental-invoice.types';
import { itemKey, undoCopy } from '../../utils/rental-invoices-view';
import { InvoiceWrites, type WriteAnswer } from './invoice-writes';

const TOAST_MS = 8000;

/**
 * Desfazer uma marca: a confirmação e o aviso com "Desfazer". Vale sempre para a cobrança que a
 * pessoa escolheu, esteja ela na tela ou não. A linha da lista é a página que atualiza.
 */
@Component({
  selector: 'app-invoice-undo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog],
  template: `
    <app-confirm-dialog
      [open]="asking() !== null"
      [title]="copy().title"
      [message]="copy().message"
      confirmLabel="Desfazer"
      [busy]="busy()"
      (confirmed)="confirm()"
      (cancelled)="cancel()"
    />
  `,
})
export class InvoiceUndo {
  private readonly api = inject(RentalInvoicesService);
  private readonly notify = inject(NotificationService);
  private readonly writes = inject(InvoiceWrites);

  /** O mês na tela: desfeita em outro, o aviso diz qual. */
  readonly month = input.required<string>();

  protected readonly asking = signal<RentalInvoiceItem | null>(null);
  protected readonly busy = computed(() => {
    const item = this.asking();
    return !!item && this.writes.isBusy(item);
  });
  protected readonly copy = computed(() => {
    const item = this.asking();
    return item ? undoCopy(item) : { title: '', message: '' };
  });
  private toast: { readonly id: number; readonly key: string } | null = null;

  constructor() {
    this.writes.answers.pipe(takeUntilDestroyed()).subscribe((answer) => {
      const { write, problem } = answer;
      if (write.kind !== 'undone') return;
      const key = itemKey(write.ref);
      const asked = this.asking();
      if (asked && itemKey(asked) === key) this.asking.set(null);
      // Desfeita, ou mudada por outra pessoa: o "Desfazer" do aviso não vale mais.
      if (this.toast?.key === key && (!problem || problem.kind === 'changed')) this.dropToast();
      this.writes.tell(answer, this.month());
    });
    inject(DestroyRef).onDestroy(() => this.dropToast());
  }

  /** Uma nota anotada pede confirmação; "não precisa" volta na hora. */
  ask(item: RentalInvoiceItem): void {
    if (item.status === 'ISSUED' && !this.writes.isBusy(item)) this.asking.set(item);
    else this.run(item);
  }

  /** O aviso de que a cobrança saiu de A emitir, com a volta. */
  offer(answer: WriteAnswer): void {
    const item = answer.result?.item ?? answer.write.item;
    this.dropToast();
    const id = this.notify.push('success', this.writes.doneText(answer, this.month()), TOAST_MS, {
      label: 'Desfazer',
      run: () => this.run(item),
    });
    this.toast = { id, key: itemKey(item) };
  }

  /** Troca de empresa: nada do que era da outra fica na tela. */
  forget(): void {
    this.asking.set(null);
    this.dropToast();
  }

  protected confirm(): void {
    const item = this.asking();
    if (item && !this.busy()) this.run(item);
  }

  protected cancel(): void {
    if (!this.busy()) this.asking.set(null);
  }

  private run(item: RentalInvoiceItem): void {
    const ref = { chargeId: item.chargeId, scope: item.scope };
    const sent = this.writes.start({ ref, kind: 'undone', item, opening: 0 }, this.api.undo(ref));
    if (!sent) this.notify.warning('Esta cobrança ainda está sendo salva. Espere um pouco.');
  }

  private dropToast(): void {
    if (this.toast) this.notify.dismiss(this.toast.id);
    this.toast = null;
  }
}
