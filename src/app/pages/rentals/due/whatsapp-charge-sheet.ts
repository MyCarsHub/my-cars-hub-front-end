import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { type Subscription, timeout } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { ownedErrors } from '../../../services/http-errors.context';
import { SessionService } from '../../../services/session.service';
import type { ChargeDue } from '../../../types/charges-due.types';
import type { RentalChargeDto } from '../../../types/rental.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { formatPhoneDisplay, nationalPhone } from '../../../utils/phone-mask';
import { RentalService } from '../rental.service';
import { chargeMessage, dueLine, paidLine, whatsAppLink } from './whatsapp-charge';

/** `closed`: canceled, in an agreement, written off. `unknown`: the check did not answer. */
type Check = 'checking' | 'open' | 'paid' | 'closed' | 'unknown';

/** About what one line of the field holds on a phone. */
const LINE = 42;
const rowsOf = (text: string): number =>
  Math.max(
    9,
    text.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / LINE)), 0),
  );

const ANSWER_LIMIT_MS = 15_000;
/** Past this the person may have been writing for a while: the payment is checked again. */
export const CHECK_IS_OLD_MS = 2 * 60_000;

/**
 * "Cobrar no WhatsApp" (canvas "Avisos de vencimento", boards Zap*): who owes, how much and the
 * ready message, which the person changes and sends from the own WhatsApp. Nothing is sent from here.
 *
 * Opening it reads the charge again. Paid or no longer open: there is no message and no way to
 * WhatsApp. Not checked: it says so, and the person decides.
 */
@Component({
  selector: 'app-whatsapp-charge-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BottomSheet, Button, FieldControl, FormField, Icon, SheetAmount],
  template: `
    <app-bottom-sheet title="Cobrar no WhatsApp" [subtitle]="who()" (closed)="closed.emit()">
      <div class="space-y-5">
        <div>
          <app-sheet-amount [cents]="due().owedCents" />
          <p class="mt-1 text-base text-fg-muted tabular-nums">{{ dueText() }}</p>
        </div>

        @switch (check()) {
          @case ('checking') {
            <div class="flex h-5 items-center" role="status">
              <span class="h-4 w-56 rounded-md bg-placeholder-fill motion-safe:animate-pulse"></span>
              <span class="sr-only">Conferindo o pagamento</span>
            </div>
          }
          @case ('open') {
            <p class="flex items-start gap-2 text-sm text-fg-body" role="status">
              @if (due().checkoutUrl) {
                <app-icon name="check" [size]="20" class="text-emerald-600 dark:text-emerald-400" />
              } @else {
                <app-icon name="info" [size]="20" class="text-fg-muted" />
              }
              <span class="min-w-0">{{ openText() }}</span>
            </p>
          }
          @case ('unknown') {
            <app-alert-banner
              variant="warning"
              message="Não conseguimos confirmar se já foi pago. Confira antes de enviar."
            />
          }
          @default {
            <app-alert-banner
              [variant]="notGenerated() ? 'warning' : 'success'"
              [message]="settledText()"
            />
          }
        }

        @if (!settled()) {
          <app-form-field
            label="Mensagem"
            hint="Mude o que quiser. Nada é enviado daqui: você envia no WhatsApp."
          >
            <textarea
              appFieldControl
              class="block w-full resize-none rounded-field border bg-surface px-4 py-3 text-base text-fg focus:outline-none focus:ring-2 focus:ring-primary-400"
              [attr.rows]="rows()"
              [value]="text()"
              (input)="onText($event)"
            ></textarea>
          </app-form-field>
        }
      </div>

      <div sheetFooter class="flex items-center justify-between gap-2 pt-2">
        @if (settled()) {
          <button type="button" appButton="neutral" class="grow" (click)="leave()">Fechar</button>
        } @else {
          @if (check() === 'unknown') {
            <button type="button" appButton="neutral" (click)="readAgain()">Conferir de novo</button>
          } @else {
            <button type="button" appButton="neutral" (click)="leave()">Cancelar</button>
          }
          <a
            appButton
            class="grow"
            target="_blank"
            rel="noopener"
            [attr.href]="check() === 'checking' ? null : link()"
            [disabled]="check() === 'checking'"
            (click)="onOpen($event)"
            >Abrir WhatsApp</a
          >
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class WhatsappChargeSheet implements OnInit {
  readonly charge = input.required<ChargeDue>();
  /** Of the driver's own record, never of the list of charges. */
  readonly phone = input.required<string>();
  /** The rental charges through the payment company; `false` = "por fora". */
  readonly automatic = input(false);

  readonly closed = output<void>();
  /** The charge is no longer what the list says: paid, or not open any more. */
  readonly changed = output<void>();

  private readonly rentals = inject(RentalService);
  private readonly company = inject(SessionService).getItem('selectedCompanyName')?.trim() || null;
  private readonly sheet = viewChild.required(BottomSheet);
  private readonly today = todayInBusinessTz();

  protected readonly check = signal<Check>('checking');
  private readonly read = signal<RentalChargeDto | null>(null);
  /** What the person wrote; `null` = the ready text, which follows the check. */
  private readonly edited = signal<string | null>(null);
  private reading: Subscription | null = null;
  private checkedAt = 0;

  protected readonly settled = computed(() => this.check() === 'paid' || this.check() === 'closed');
  /** The line of the list with what the check brought: the link of now and a discount given since. */
  protected readonly due = computed<ChargeDue>(() => {
    const charge = this.charge();
    const now = this.read();
    if (!now || this.check() === 'paid') return charge;
    return {
      ...charge,
      checkoutUrl: now.checkoutUrl,
      owedCents: Math.min(charge.owedCents, now.amount),
    };
  });
  protected readonly who = computed(() =>
    [formatPersonName(this.charge().driverName), formatPhoneDisplay(nationalPhone(this.phone()))]
      .filter(Boolean)
      .join(', '),
  );
  protected readonly dueText = computed(() =>
    dueLine(this.charge().dueDate, this.today, this.settled()),
  );
  protected readonly openText = computed(() => {
    if (this.due().checkoutUrl) return 'Conferimos agora: ainda sem pagamento.';
    return this.automatic()
      ? 'Cobrança sem link de pagamento. Dê baixa quando receber.'
      : 'Cobrança por fora: sem link. Dê baixa quando receber.';
  });
  protected readonly notGenerated = computed(() => this.read()?.status === 'FAILED');
  protected readonly settledText = computed(() => {
    const now = this.read();
    if (this.notGenerated()) return 'Esta cobrança não foi gerada. Gere de novo no aluguel antes de cobrar.';
    return this.check() === 'paid' && now
      ? paidLine(now, this.today)
      : 'Esta cobrança não está mais em aberto. Não precisa cobrar.';
  });
  private readonly ready = computed(() =>
    chargeMessage(this.due(), { company: this.company, today: this.today }),
  );
  protected readonly text = computed(() => this.edited() ?? this.ready());
  protected readonly link = computed(() =>
    whatsAppLink(nationalPhone(this.phone()) ?? '', this.text()),
  );
  /** The ready text shows whole on a phone; what the person writes does not move the sheet. */
  protected readonly rows = computed(() => rowsOf(this.ready()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reading?.unsubscribe());
  }

  ngOnInit(): void {
    this.readAgain();
  }

  protected readAgain(): void {
    this.reading?.unsubscribe();
    this.check.set('checking');
    this.reading = this.rentals
      .getById(this.charge().rentalId, ownedErrors())
      .pipe(timeout(ANSWER_LIMIT_MS))
      .subscribe({
        next: ({ charges }) => this.onRead(charges),
        error: () => this.check.set('unknown'),
      });
  }

  private onRead(charges: readonly RentalChargeDto[]): void {
    // No charge at all is an answer without access to them, never "it is gone".
    if (charges.length === 0) {
      this.check.set('unknown');
      return;
    }
    const now = charges.find(({ id }) => id === this.charge().chargeId) ?? null;
    this.read.set(now);
    this.checkedAt = Date.now();
    if (now?.status === 'PENDING' || now?.status === 'PAST_DUE') {
      this.check.set('open');
      return;
    }
    this.check.set(now?.status === 'PAID' ? 'paid' : 'closed');
    this.changed.emit();
  }

  protected onText(event: Event): void {
    this.edited.set((event.target as HTMLTextAreaElement).value);
  }

  /** The link itself opens WhatsApp, so no browser blocks it; here it is only held back or let go. */
  protected onOpen(event: Event): void {
    if (this.check() === 'open' && Date.now() - this.checkedAt > CHECK_IS_OLD_MS) {
      event.preventDefault();
      this.readAgain();
      return;
    }
    this.leave();
  }

  protected leave(): void {
    this.sheet().requestClose();
  }
}
