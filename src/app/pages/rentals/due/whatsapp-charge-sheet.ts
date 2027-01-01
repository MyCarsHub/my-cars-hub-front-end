import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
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
import { formatBrl } from '../../../pipes/brl.pipe';
import { ownedErrors } from '../../../services/http-errors.context';
import { SessionService } from '../../../services/session.service';
import type { ChargeDue } from '../../../types/charges-due.types';
import type { ChargeStatus, RentalChargeDto } from '../../../types/rental.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { formatPhoneDisplay, nationalPhone } from '../../../utils/phone-mask';
import { RentalService } from '../rental.service';
import {
  type MessageFacts,
  chargeMessage,
  dueLine,
  messageFacts,
  oldFacts,
  paidLine,
  whatsAppLink,
} from './whatsapp-charge';

/** `closed`: canceled, in an agreement, written off. `unknown`: the check did not answer. */
type Check = 'checking' | 'open' | 'paid' | 'closed' | 'unknown';

const isOpen = (status: ChargeStatus): boolean => status === 'PENDING' || status === 'PAST_DUE';

/** About what one line of the field holds on a phone. */
const LINE = 42;
const rowsOf = (text: string): number =>
  Math.max(
    9,
    text.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / LINE)), 0),
  );

const ANSWER_LIMIT_MS = 15_000;
/** After "Conferir de novo" the same button becomes the way out: a second tap of the same gesture waits. */
const SECOND_TAP_MS = 700;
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
          @if (othersText(); as more) {
            <p class="mt-1 text-sm text-pretty text-fg-muted tabular-nums" data-other-charges>{{ more }}</p>
          }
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
          @if (outdated(); as what) {
            <app-alert-banner variant="warning" data-old-message>
              Mudou {{ what }} desde que você escreveu.
              <button
                type="button"
                class="flex min-h-11 items-center font-semibold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
                (click)="useReady()"
              >
                Usar a mensagem atualizada
              </button>
            </app-alert-banner>
          }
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
        <!-- One button in every state, and the first focus: in the field a phone would raise the
             keyboard over the message, and what the check says never takes the focus away. -->
        <button
          #first
          type="button"
          appButton="neutral"
          data-autofocus
          [phase]="retrying() ? 'busy' : 'idle'"
          [class.grow]="settled()"
          (click)="onFirst()"
        >
          {{ firstLabel() }}
        </button>
        @if (!settled()) {
          <a
            appButton
            class="grow"
            role="link"
            tabindex="0"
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
  /** What else is open in the same rental, as the list knows it, and the last day it looks at. */
  readonly others = input<readonly ChargeDue[]>([]);
  readonly until = input<string | null>(null);
  /** The rental charges through the payment company; `false` = "por fora". */
  readonly automatic = input(false);

  readonly closed = output<void>();
  /** The charge is no longer what the list says: paid, or not open any more. */
  readonly changed = output<void>();

  private readonly rentals = inject(RentalService);
  private readonly company = inject(SessionService).getItem('selectedCompanyName')?.trim() || null;
  private readonly sheet = viewChild.required(BottomSheet);
  private readonly first = viewChild.required<string, ElementRef<HTMLElement>>('first', {
    read: ElementRef,
  });
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly today = todayInBusinessTz();

  protected readonly check = signal<Check>('checking');
  private readonly read = signal<RentalChargeDto | null>(null);
  /** Every charge of the rental, from the last check that answered. */
  private readonly all = signal<readonly RentalChargeDto[] | null>(null);
  /** What the person wrote; `null` = the ready text, which follows the check. */
  private readonly edited = signal<string | null>(null);
  /** What the ready text stated when the person started to write. */
  private readonly writtenOn = signal<MessageFacts | null>(null);
  /** The new check that the person asked for is on its way. */
  protected readonly retrying = signal(false);
  private quietUntil = 0;
  private reading: Subscription | null = null;
  private checkedAt = 0;

  protected readonly settled = computed(() => this.check() === 'paid' || this.check() === 'closed');
  protected readonly firstLabel = computed(() => {
    if (this.settled()) return 'Fechar';
    return this.check() === 'unknown' || this.retrying() ? 'Conferir de novo' : 'Cancelar';
  });
  /** The line of the list with what the check brought: the link and the day of now, a discount since. */
  protected readonly due = computed<ChargeDue>(() => {
    const charge = this.charge();
    const now = this.read();
    if (!now) return charge;
    const dueDate = now.dueDate ?? charge.dueDate;
    if (this.check() === 'paid') return { ...charge, dueDate };
    return {
      ...charge,
      dueDate,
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
    dueLine(this.due().dueDate, this.today, this.settled()),
  );
  private readonly othersCents = computed<readonly number[]>(() => {
    const listed = new Map(this.others().map((c) => [c.chargeId, c.owedCents]));
    const now = this.all();
    if (!now) return [...listed.values()];
    const until = this.until();
    return now
      .filter(
        ({ id, status, dueDate }) =>
          id !== this.charge().chargeId &&
          isOpen(status) &&
          (listed.has(id) || (!!until && !!dueDate && dueDate <= until)),
      )
      .map(({ id, amount }) => Math.min(listed.get(id) ?? amount, amount));
  });
  /** The message is about one charge; the sheet does not hide that there are more. */
  protected readonly othersText = computed(() => {
    const cents = this.othersCents();
    if (cents.length === 0) return null;
    const many = cents.length === 1 ? '1 cobrança' : `${cents.length} cobranças`;
    const sum = formatBrl(cents.reduce((all, one) => all + one, 0));
    return `Há mais ${many} deste aluguel em aberto, ${sum}.`;
  });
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
  /** The text of the person states something that changed since: said, and never sent without a word. */
  protected readonly outdated = computed(() => {
    const edited = this.edited();
    const before = this.writtenOn();
    return edited === null || !before ? null : oldFacts(edited, before, messageFacts(this.due()));
  });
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
        next: ({ charges }) => {
          this.endRetry();
          this.onRead(charges);
        },
        error: () => {
          this.endRetry();
          this.check.set('unknown');
        },
      });
  }

  private endRetry(): void {
    if (!this.retrying()) return;
    this.retrying.set(false);
    this.quietUntil = Date.now() + SECOND_TAP_MS;
  }

  private onRead(charges: readonly RentalChargeDto[]): void {
    // No charge at all is an answer without access to them, never "it is gone".
    if (charges.length === 0) {
      this.check.set('unknown');
      return;
    }
    const now = charges.find(({ id }) => id === this.charge().chargeId) ?? null;
    this.read.set(now);
    this.all.set(charges);
    this.checkedAt = Date.now();
    if (now && isOpen(now.status)) {
      this.check.set('open');
      return;
    }
    this.check.set(now?.status === 'PAID' ? 'paid' : 'closed');
    this.changed.emit();
    afterNextRender(() => this.keepFocus(), { injector: this.injector });
  }

  /** The message and the link left with the focus: it goes to the button that stays. */
  private keepFocus(): void {
    const active = this.doc.activeElement;
    if (active && active !== this.doc.body && active.isConnected) return;
    this.first().nativeElement.focus({ preventScroll: true });
  }

  protected onFirst(): void {
    if (this.retrying() || Date.now() < this.quietUntil) return;
    if (this.check() !== 'unknown') {
      this.leave();
      return;
    }
    this.retrying.set(true);
    this.readAgain();
  }

  protected useReady(): void {
    this.edited.set(null);
    this.writtenOn.set(null);
    this.first().nativeElement.focus({ preventScroll: true });
  }

  protected onText(event: Event): void {
    if (this.edited() === null) this.writtenOn.set(messageFacts(this.due()));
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
