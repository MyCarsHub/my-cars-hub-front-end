import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { DateField } from '../../../components/core/date-field/date-field';
import { Icon } from '../../../components/core/icon/icon';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { OptionGroup } from '../../../components/option-group/option-group';
import type {
  ChargeResolutionOutcome,
  ChargeResolutionRequest,
} from '../../../types/charge-resolution.types';
import type { RentalChargeDto, RentalResponseDto } from '../../../types/rental.types';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../../utils/ptbr-number';
import { brl } from '../charges-flex/charges-flex';
import {
  chargePeriod,
  daysValueCents,
  driverOf,
  outcomeLabel,
  overdueLine,
  periodLine,
  resolutionEffects,
  resolutionOptions,
  returnedHint,
  returnedProblem,
} from './charge-resolution';

const QUESTION = 'O que aconteceu com esta parcela?';
const NOTE_MAX = 500;
/** A month has one block per day. */
const MAX_BLOCKS = 31;

const FIELD =
  'w-full rounded-field border bg-surface px-4 text-base text-fg tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-400';

/**
 * "Resolver parcela": the question and the step of each answer, in one sheet. It only collects:
 * `answered` carries the answer and whoever opened it saves (the page of an ended rental) or keeps it
 * for later (`closing`, inside the finishing dialog). Nothing is sent before the orange button.
 */
@Component({
  selector: 'app-resolve-charge-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner, BottomSheet, Button, DateField, FieldControl, FormField, Icon, NgTemplateOutlet,
    OptionGroup, SheetAmount, UnitBlocks,
  ],
  template: `
    <app-bottom-sheet [title]="title()" [subtitle]="subtitle()" [busy]="busy()" (closed)="onClosed()">
      <div #step tabindex="-1" class="space-y-5 py-1 focus:outline-none" data-testid="resolve-charge-sheet">
        @if (error(); as message) {
          <app-alert-banner variant="error" [message]="message" data-testid="resolve-error" />
        }

        @if (outcome() === null || outcome() === 'LOSS' || over() === 'changed') {
          <div>
            <app-sheet-amount [cents]="charge().amount" />
            <p class="mt-1 text-base text-fg-muted tabular-nums">{{ overdue() }}</p>
          </div>
        }

        @switch (over() === 'changed' ? 'over' : outcome()) {
          @case (null) {
            <app-option-group testId="resolve" [ariaLabel]="question" [columns]="1" [options]="options()"
              [value]="choice()" (valueChange)="choice.set($event)" />
          }
          @case ('NOT_OWED') {
            <app-date-field label="Quando o carro voltou?" [required]="false" [min]="rental().startDate" [max]="today()"
              [hint]="dateHint()" [message]="dateProblem()" [disabled]="busy()" [(value)]="returnedOn" />
          }
          @case ('DAYS_USED') {
            <div class="space-y-2.5">
              <app-unit-blocks class="h-6 text-brand-blue-strong dark:text-brand-blue" [total]="periodDays()"
                [on]="days() ?? 0" [max]="maxBlocks" />
              <p class="text-base text-fg-body tabular-nums" data-testid="resolve-days-line">{{ daysLine() }}</p>
            </div>
            <div class="grid grid-cols-2 items-start gap-3">
              <app-form-field label="Dias usados" [hint]="daysHint()" [error]="daysProblem()">
                <input appFieldControl [class]="field" inputmode="numeric" autocomplete="off" maxlength="3"
                  data-testid="resolve-days" [disabled]="busy()" [value]="daysText()" (input)="onDays($event)" />
              </app-form-field>
              <app-form-field label="Valor a cobrar" hint="Sugerido. Pode mudar." [error]="amountProblem()">
                <span class="relative block">
                  <span class="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base text-fg" aria-hidden="true">R$</span>
                  <input appFieldControl [class]="field" class="pl-10.5!" inputmode="decimal" autocomplete="off"
                    data-testid="resolve-amount" [disabled]="busy()" [value]="amountText()" (input)="onAmount($event)" />
                </span>
              </app-form-field>
            </div>
          }
        }

        @if (outcome() === null || single()) {
          @if (canAgree()) {
            <button type="button" data-testid="resolve-agreement" (click)="leave('agreement')" [class]="link"
              class="text-primary-700 dark:text-primary-400">Prefere parcelar? Fazer um acordo</button>
          }
          @if (initial()) {
            <button type="button" data-testid="resolve-clear" (click)="leave('cleared')" [class]="link"
              class="text-fg-soft">Deixar em atraso</button>
          }
        }

        @if (over() === 'changed' ? null : outcome(); as chosen) {
          @if (chosen === 'LOSS') { <ng-container [ngTemplateOutlet]="what" /> }
          <app-form-field label="Observação (opcional)" hint="Fica no histórico do aluguel.">
            <textarea appFieldControl rows="2" [class]="field" class="block resize-none py-3" [attr.maxlength]="noteMax"
              data-testid="resolve-note" [disabled]="busy()" [value]="note()" (input)="onNote($event)"></textarea>
          </app-form-field>
          @if (chosen !== 'LOSS') { <ng-container [ngTemplateOutlet]="what" /> }
          @if (chosen === 'LOSS') {
            <p class="text-base text-pretty text-fg-muted">
              Se ele pagar um dia, você marca como paga. Também dá para desfazer.
            </p>
          }
          @if (closing(); as when) {
            <p class="text-base text-pretty text-fg-muted" data-testid="resolve-when">{{ when }}</p>
          }
        }
      </div>

      <div sheetFooter class="flex flex-wrap-reverse gap-2">
        @if (outcome() === null) {
          <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5" (click)="leave(null)">Cancelar</button>
          <button type="button" appButton class="min-w-fit grow basis-2/5" data-testid="resolve-next"
            [disabled]="!chosen()" (click)="next()">Continuar</button>
        } @else {
          <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5" data-testid="resolve-back"
            [disabled]="busy()" (click)="single() ? leave(null) : show(null)">{{ single() ? 'Cancelar' : 'Voltar' }}</button>
          @if (over()) {
            <button type="button" appButton class="min-w-fit grow basis-2/5" data-testid="resolve-see"
              (click)="leave(null)">Ver a parcela</button>
          } @else {
            <button type="button" appButton class="min-w-fit grow basis-2/5" data-testid="resolve-submit"
              [disabled]="!busy() && !answer()" [phase]="busy() ? 'busy' : 'idle'" (click)="submit()">{{ submitLabel() }}</button>
          }
        }
      </div>
    </app-bottom-sheet>

    <ng-template #what>
      <ul class="space-y-3" data-testid="resolve-effects">
        @for (e of effects(); track e.icon) {
          <li class="flex items-start gap-3 text-base text-fg-body">
            <app-icon [name]="e.icon" [size]="20" class="mt-0.5 flex-none text-fg-muted" />
            <span class="min-w-0 text-pretty tabular-nums">{{ e.text }}</span>
          </li>
        }
      </ul>
    </ng-template>
  `,
})
export class ResolveChargeSheet implements OnInit {
  /** Always the charge of the page as it is now: a re-read behind the sheet changes what it says. */
  readonly charge = input.required<RentalChargeDto>();
  readonly rental = input.required<RentalResponseDto>();
  /** The name of its row: "Semana 10". */
  readonly name = input.required<string>();
  readonly driverName = input<string | null>(null);
  readonly today = input.required<string>();
  /** The day the rental ended, to start the date from when it fits; the person can change it. */
  readonly returnedDay = input<string | null>(null);
  /** Inside the finishing dialog: the sentence that says when the answer starts to count. */
  readonly closing = input<string | null>(null);
  /** The answer given before, on "Mudar". */
  readonly initial = input<ChargeResolutionRequest | null>(null);
  readonly canAgree = input(false);
  readonly busy = input(false);
  /** What went wrong, already in the words of the company. */
  readonly error = input<string | null>(null);
  /**
   * Nothing else to send from here, the way out is the list: the answer was `lost` (what was asked
   * stays on the screen), or the charge `changed` and no longer takes one (its effects would be false).
   */
  readonly over = input<'lost' | 'changed' | null>(null);

  readonly answered = output<ChargeResolutionRequest>();
  /** Another step or another value: the last refusal no longer speaks of what is on the screen. */
  readonly edited = output<void>();
  readonly cleared = output<void>();
  readonly agreement = output<void>();
  readonly closed = output<void>();

  protected readonly question = QUESTION;
  protected readonly field = FIELD;
  protected readonly link =
    'press flex min-h-11 items-center text-left text-base font-medium underline underline-offset-4 ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
  protected readonly noteMax = NOTE_MAX;
  protected readonly maxBlocks = MAX_BLOCKS;

  private readonly injector = inject(Injector);
  private readonly sheet = viewChild.required(BottomSheet);
  private readonly step = viewChild.required<ElementRef<HTMLElement>>('step');
  private then: 'agreement' | 'cleared' | null = null;

  protected readonly choice = signal<readonly string[]>([]);
  /** Null = the question itself. */
  protected readonly outcome = signal<ChargeResolutionOutcome | null>(null);
  protected readonly returnedOn = signal('');
  protected readonly daysText = signal('');
  /** The person wrote the value: a charge that changes behind the sheet no longer moves it. */
  private typed = false;
  protected readonly amountText = linkedSignal<number, string>({
    source: () => this.charge().amount,
    computation: (_, previous) => (previous && this.typed ? previous.value : untracked(() => this.suggested())),
  });
  protected readonly note = signal('');

  private readonly period = computed(() => chargePeriod(this.charge(), this.rental()));
  protected readonly periodDays = computed(() => this.period()?.days ?? 0);
  protected readonly options = computed(() => resolutionOptions(this.charge(), this.period()));
  /** Only one answer is possible: the sheet opens in it, with no question to go back to. */
  protected readonly single = signal(false);
  protected readonly chosen = computed(
    () => this.options().find((o) => o.value === this.choice()[0]) ?? null,
  );

  protected readonly title = computed(() => {
    const outcome = this.outcome();
    return outcome ? outcomeLabel(outcome) : QUESTION;
  });
  protected readonly subtitle = computed(() => periodLine(this.name(), this.period()));
  protected readonly overdue = computed(() => overdueLine(this.charge(), this.today()));

  protected readonly dateHint = computed(() => {
    const period = this.period();
    return period ? returnedHint(this.charge(), period, this.rental().billingFrequency) : '';
  });
  protected readonly dateProblem = computed(() => {
    const period = this.period();
    return period
      ? returnedProblem(this.returnedOn(), this.charge(), period, this.rental(), this.today())
      : null;
  });

  protected readonly days = computed<number | null>(() => {
    const n = Number(this.daysText());
    return this.daysText() && n >= 1 && n < this.periodDays() ? n : null;
  });
  protected readonly daysHint = computed(() => {
    const last = this.periodDays() - 1;
    return last === 1 ? 'Só pode ser 1.' : `De 1 a ${last}.`;
  });
  protected readonly daysProblem = computed(() =>
    this.daysText() && this.days() === null ? this.daysHint() : null,
  );
  protected readonly daysLine = computed(() => {
    const total = this.periodDays();
    const perDay = brl(daysValueCents(this.charge().amount, total, 1));
    return `${this.days() ?? 0} de ${total} dias, a ${perDay} por dia`;
  });
  private readonly amount = computed<number | null>(() => {
    const cents = parsePtBrMoneyCents(this.amountText()).scaled;
    return cents !== null && cents > 0 && cents < this.charge().amount ? cents : null;
  });
  protected readonly amountProblem = computed(() =>
    this.amountText() && this.amount() === null
      ? `Precisa ser menor que ${brl(this.charge().amount)}, o valor da parcela.`
      : null,
  );

  protected readonly effects = computed(() => {
    const outcome = this.outcome();
    return outcome
      ? resolutionEffects(outcome, this.charge().amount, this.amount(), driverOf(this.driverName()))
      : [];
  });

  protected readonly submitLabel = computed(() => {
    switch (this.outcome()) {
      case 'NOT_OWED':
        return 'Não cobrar esta parcela';
      case 'DAYS_USED': {
        const cents = this.amount();
        return cents === null ? 'Cobrar' : `Cobrar ${brl(cents)}`;
      }
      default:
        return 'Registrar perda';
    }
  });

  /** The body, or null while a field is missing or wrong. */
  protected readonly answer = computed<ChargeResolutionRequest | null>(() => {
    const outcome = this.outcome();
    const text = this.note().trim();
    const rest = { expectedAmount: this.charge().amount, ...(text && { note: text }) };
    switch (outcome) {
      case null:
        return null;
      case 'LOSS':
        return { outcome, ...rest };
      case 'NOT_OWED':
        return this.returnedOn() && !this.dateProblem()
          ? { outcome, returnedOn: this.returnedOn(), ...rest }
          : null;
      case 'DAYS_USED': {
        const daysUsed = this.days();
        const amount = this.amount();
        return daysUsed && amount ? { outcome, daysUsed, amount, ...rest } : null;
      }
    }
  });

  ngOnInit(): void {
    const before = this.initial();
    if (before) {
      this.choice.set([before.outcome]);
      this.note.set(before.note ?? '');
    }
    const period = this.period();
    const day = this.returnedDay();
    this.returnedOn.set(before?.returnedOn ?? (period && day && day <= period.start ? day : ''));
    const [only, other] = this.options();
    if (only && !other) {
      this.single.set(true);
      this.outcome.set(only.value as ChargeResolutionOutcome);
    }
    if (before?.daysUsed) {
      this.daysText.set(String(before.daysUsed));
      this.amountText.set(formatPtBrMoney(before.amount));
      this.typed = this.amountText() !== this.suggested();
    }
  }

  protected next(): void {
    const chosen = this.chosen();
    if (chosen) this.show(chosen.value as ChargeResolutionOutcome);
  }

  protected show(outcome: ChargeResolutionOutcome | null): void {
    this.outcome.set(outcome);
    this.edited.emit();
    // The button that was pressed is gone: the focus goes to the new step, not to the page behind.
    afterNextRender(() => this.step().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected onDays(event: Event): void {
    const field = event.target as HTMLInputElement;
    const digits = field.value.replace(/\D/g, '');
    field.value = digits;
    this.daysText.set(digits);
    this.typed = false;
    this.amountText.set(this.suggested());
    this.edited.emit();
  }

  /** The days used at the value of the charge as it is now. */
  private suggested(): string {
    const days = this.days();
    const cents = days && daysValueCents(this.charge().amount, this.periodDays(), days);
    return cents ? formatPtBrMoney(cents) : '';
  }

  protected onAmount(event: Event): void {
    this.typed = true;
    this.amountText.set(applyPtBrMoneyMask(event, this.amountText()).value);
    this.edited.emit();
  }

  protected onNote(event: Event): void {
    this.note.set((event.target as HTMLTextAreaElement).value.slice(0, NOTE_MAX));
  }

  protected submit(): void {
    const answer = this.answer();
    if (answer && !this.busy()) this.answered.emit(answer);
  }

  protected leave(then: 'agreement' | 'cleared' | null): void {
    this.then = then;
    this.sheet().requestClose();
  }

  /** Whoever saved closes the sheet, with its way out. */
  close(): void {
    this.sheet().requestClose(true);
  }

  protected onClosed(): void {
    const then = this.then;
    if (then) this[then].emit();
    this.closed.emit();
  }
}
