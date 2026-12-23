import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { DetailDialog } from '../../../components/core/detail-dialog/detail-dialog';
import { UiNext } from '../../../services/ui-next.service';
import { DriverCharge } from '../../../types/driver-charges.types';
import { DriverPix } from './driver-pix';
import { DriverPixCode } from './driver-pix-code';
import { DRIVER_RENTAL_TODAY, fullDate, isOverdue, money } from './driver-rental-view';

/**
 * "Pagar cobrança" — the driver's popup to pay ONE open charge: the value, the Pix QR code
 * and "copia e cola", and the gateway invoice ("Ver fatura"). Bottom sheet on the phone,
 * 480px box from `sm` up (the app's `DetailDialog`, which already traps focus, locks the
 * scroll and closes on Esc).
 *
 * The Pix is asked for when the popup opens (`GET .../charges/{id}/pix`). On a 404/409/503
 * the server's pt-BR message is shown as it came and the invoice page (`checkoutUrl`) is
 * offered instead. There is no bank slip: charges are issued as Pix. Late fees are not
 * computed here: the backend does not send them.
 */
@Component({
  selector: 'app-driver-pay-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DetailDialog, DriverPixCode],
  providers: [DriverPix],
  templateUrl: './driver-pay-sheet.html',
})
export class DriverPaySheet {
  readonly rentalId = input.required<string>();
  /** The charge to pay; `null` keeps the popup closed. */
  readonly charge = input<DriverCharge | null>(null);
  /** How the charge is called on the screen ("Semana 10 · Aluguel semanal"). */
  readonly chargeTitle = input<string>('');
  readonly closed = output<void>();

  protected readonly pix = inject(DriverPix);
  private readonly next = inject(UiNext).on;
  private readonly today = inject(DRIVER_RENTAL_TODAY);

  private readonly chargeId = computed(() => this.charge()?.id ?? null);

  protected readonly amount = computed(() => {
    const c = this.charge();
    return c ? money(c.amount) : '';
  });

  protected readonly overdue = computed(() => {
    const c = this.charge();
    return c ? isOverdue(c, this.today()) : false;
  });

  protected readonly subtitle = computed(() => {
    const c = this.charge();
    if (!c) return '';
    if (!c.dueDate) return this.chargeTitle();
    const when = this.overdue() ? 'venceu em' : 'vence';
    return `${this.chargeTitle()}${this.next() ? ',' : ' ·'} ${when} ${fullDate(c.dueDate)}`;
  });

  protected readonly checkoutUrl = computed(() => this.charge()?.checkoutUrl ?? null);

  constructor() {
    // Keyed on the charge ID, not the object: the detail refetches the charges quietly when
    // the driver comes back to the tab, which hands in a NEW object for the same charge.
    // Re-asking the Pix then would blank a good code (or swap it for a transient 503).
    effect(() => {
      this.chargeId();
      untracked(() => this.pix.ask(this.rentalId(), this.charge()));
    });
  }

  protected close(): void {
    this.closed.emit();
  }

  protected async copy(): Promise<void> {
    if (await this.pix.copy()) this.closed.emit();
  }

  /** "Ver fatura" and, after a Pix failure, "Abrir página de pagamento": the same page. */
  protected openCheckout(): void {
    this.pix.openInvoice(this.checkoutUrl());
  }
}
