import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  model,
  signal,
  viewChildren,
} from '@angular/core';

import { todayInBusinessTz } from '../../utils/business-clock';
import { mediaQuerySignal } from '../../utils/viewport';
import { Calendar } from '../calendar-field/calendar';
import { addDays, brDay, isDay, outOfBounds } from '../calendar-field/calendar-math';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { Button } from '../core/button/button';
import { CHOICE_CHOSEN, CHOICE_FILL } from '../core/selection-marker/selection-marker';
import { RovingChoice } from '../roving-focus/roving-focus';

let nextId = 0;

type Choice = 'today' | 'yesterday' | 'other';

interface DayOption {
  readonly value: Choice;
  readonly label: string;
  readonly detail: string;
  readonly off: boolean;
}

/** "22/12". */
function shortDay(iso: string): string {
  return brDay(iso).slice(0, 5);
}

/**
 * "Quando foi?": Hoje, Ontem ou Outro dia. Devolve UMA data (`yyyy-MM-dd`) por `[(value)]`; vazio
 * deixa as três sem marca. Peça só do visual novo.
 *
 * - "Outro dia" no celular abre a folha com o calendário e só vale no botão "Usar 20/12"; fechar a
 *   folha não muda nada. No computador o calendário abre embaixo e cada toque já vale.
 * - Hoje e Ontem ficam apagados quando `min`, `max` ou `blockedDays` não os deixam.
 * - Os dias marcados (`doneDays`, `markedDays`) são os do `app-calendar`.
 */
@Component({
  selector: 'app-day-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, Calendar],
  host: { class: 'block' },
  template: `
    <p [id]="id" class="mb-1.5 text-sm font-medium text-fg-soft">
      {{ label() }}
      @if (required()) {
        <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
      }
    </p>
    <div
      role="radiogroup"
      class="grid grid-cols-3 gap-2"
      [attr.aria-labelledby]="id"
      [attr.aria-required]="required() ? 'true' : null"
      [attr.aria-invalid]="error() ? 'true' : null"
      [attr.aria-describedby]="error() ? id + '-err' : null"
      (keydown)="keyboard.onKeydown($event)"
      (focusin)="keyboard.onFocusIn($event)"
      (focusout)="keyboard.onFocusOut($event)"
    >
      @for (o of options(); track o.value; let i = $index) {
        <button
          #item
          type="button"
          role="radio"
          class="press flex min-h-16 min-w-0 flex-col items-center justify-center rounded-inner px-1 py-2
                 transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-40
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          [class]="o.value === choice() ? chosen : idle"
          [attr.aria-checked]="o.value === choice()"
          [attr.aria-disabled]="o.off ? 'true' : null"
          [attr.tabindex]="i === keyboard.index() ? 0 : -1"
          [attr.data-testid]="'day-' + o.value"
          (click)="choose(o.value)"
        >
          <span class="text-base font-semibold">{{ o.label }}</span>
          <span class="text-sm tabular-nums">{{ o.detail }}</span>
        </button>
      }
    </div>
    @if (error(); as e) {
      <p
        class="mt-1.5 text-sm font-medium text-rose-700 dark:text-rose-300"
        role="alert"
        [id]="id + '-err'"
      >
        {{ e }}
      </p>
    }

    @if (open() || beside()) {
      @if (wide()) {
        <div
          [class]="beside() ? 'mt-4' : 'mt-3 max-w-sm rounded-inner bg-fg/[0.04] p-3'"
          data-testid="day-calendar"
        >
          <app-calendar
            [(value)]="value"
            [focusOnOpen]="!beside()"
            [min]="min()"
            [max]="max()"
            [blockedDays]="blockedDays()"
            [doneDays]="doneDays()"
            [doneLabel]="doneLabel()"
            [markedDays]="markedDays()"
            [markedLabel]="markedLabel()"
          />
        </div>
      } @else {
        <app-bottom-sheet
          #sheet
          [title]="label()"
          [subtitle]="rangeText()"
          (closed)="open.set(false)"
        >
          <app-calendar
            [(value)]="draft"
            [min]="min()"
            [max]="max()"
            [blockedDays]="blockedDays()"
            [doneDays]="doneDays()"
            [doneLabel]="doneLabel()"
            [markedDays]="markedDays()"
            [markedLabel]="markedLabel()"
          />
          <button
            sheetFooter
            type="button"
            appButton
            full
            data-testid="day-use"
            [disabled]="!draftText()"
            (click)="value.set(draft()); sheet.requestClose()"
          >
            {{ draftText() ? 'Usar ' + draftText() : 'Escolha o dia' }}
          </button>
        </app-bottom-sheet>
      }
    }
  `,
})
export class DayChoice {
  readonly label = input.required<string>();
  readonly required = input(false);
  /** yyyy-MM-dd */
  readonly value = model('');
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  readonly error = input<string | null>(null);
  /** Dias marcados e vedados: ver `Calendar`. */
  readonly blockedDays = input<ReadonlySet<string> | null>(null);
  readonly doneDays = input<ReadonlySet<string> | null>(null);
  readonly doneLabel = input('Já repassado');
  readonly markedDays = input<ReadonlySet<string> | null>(null);
  readonly markedLabel = input('Dia em que entrou aluguel');
  /** No computador o calendário já nasce aberto (a coluna da direita de uma folha larga). */
  readonly alwaysOpen = input(false);

  protected readonly id = `day-choice-${++nextId}`;
  protected readonly wide = mediaQuerySignal('(min-width: 64rem)');
  protected readonly beside = computed(() => this.alwaysOpen() && this.wide());
  protected readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly draft = signal('');
  private readonly today = signal(todayInBusinessTz());
  private readonly items = viewChildren<ElementRef<HTMLButtonElement>>('item');

  protected readonly chosen = CHOICE_CHOSEN;
  protected readonly idle = `${CHOICE_FILL} text-fg`;

  protected readonly choice = computed<Choice | null>(() => {
    const value = this.value();
    if (!isDay(value)) return null;
    if (value === this.today()) return 'today';
    return value === addDays(this.today(), -1) ? 'yesterday' : 'other';
  });

  protected readonly options = computed<readonly DayOption[]>(() => {
    const today = this.today();
    const yesterday = addDays(today, -1);
    return [
      { value: 'today', label: 'Hoje', detail: shortDay(today), off: this.isOff(today) },
      {
        value: 'yesterday',
        label: 'Ontem',
        detail: shortDay(yesterday),
        off: this.isOff(yesterday),
      },
      {
        value: 'other',
        label: 'Outro dia',
        detail: this.choice() === 'other' ? shortDay(this.value()) : 'Escolher',
        off: false,
      },
    ];
  });

  protected readonly draftText = computed(() => {
    const day = this.draft();
    return isDay(day) && !this.isOff(day) ? shortDay(day) : '';
  });

  /** "De 07/12 até hoje": o que dá para escolher. */
  protected readonly rangeText = computed(() => {
    const min = this.min();
    const max = this.max();
    const end = max === this.today() ? 'hoje' : max && shortDay(max);
    if (min && end) return `De ${shortDay(min)} até ${end}`;
    if (min) return `A partir de ${shortDay(min)}`;
    return end ? `Até ${end}` : null;
  });

  protected readonly keyboard = new RovingChoice<Choice | null>({
    options: this.options,
    value: this.choice,
    items: this.items,
    choose: (value) => value && this.choose(value),
  });

  protected choose(choice: Choice): void {
    // Uma tela aberta de um dia para o outro: "Hoje" é o de agora.
    this.today.set(todayInBusinessTz());
    if (choice === 'other' && this.beside()) {
      this.host.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus();
      return;
    }
    if (choice === 'other') {
      this.draft.set(this.value());
      this.open.set(true);
      return;
    }
    const day = choice === 'today' ? this.today() : addDays(this.today(), -1);
    if (this.isOff(day)) return;
    this.open.set(false);
    this.value.set(day);
  }

  private isOff(day: string): boolean {
    return outOfBounds(day, this.min(), this.max()) || !!this.blockedDays()?.has(day);
  }
}
