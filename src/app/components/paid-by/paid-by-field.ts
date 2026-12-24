import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';
import { UiNext } from '../../services/ui-next.service';
import { type OptionCard, OptionGroup } from '../option-group/option-group';
import {
  SegmentedToggle,
  SegmentedToggleOption,
} from '../segmented-toggle/segmented-toggle';
import {
  EXPENSE_PAID_BY_LABELS,
  EXPENSE_PAID_BY_VALUES,
  ExpensePaidBy,
  paidByOrDefault,
} from '../../types/expense-paid-by.types';

/**
 * Pill marcado: superfície clara sobre o trilho sunken, texto escuro. Fundo e
 * sombra vão por `style` porque o `SegmentedToggle` escreve os dois inline —
 * mesmo acento do seletor de ordenação do roadmap, com tokens que já trocam no
 * tema escuro. O laranja da marca fica de fora de propósito: isto é uma
 * marcação neutra, não uma ação primária.
 */
const ACTIVE_BACKGROUND = 'var(--color-surface)';
const ACTIVE_SHADOW = '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)';

const OPTIONS: readonly SegmentedToggleOption<ExpensePaidBy>[] = EXPENSE_PAID_BY_VALUES.map((value) => ({
  value,
  label: EXPENSE_PAID_BY_LABELS[value],
  activeBackground: ACTIVE_BACKGROUND,
  activeShadow: ACTIVE_SHADOW,
}));

/**
 * Tom `brand`: o mesmo seletor da Frequência do Novo aluguel — pílula marcada em laranja
 * sólido com texto branco, que aparece igual nos dois temas. O neutro de cima usa
 * `--color-surface`, que no escuro é a mesma cor do card (a opção marcada sumia).
 */
const BRAND_OPTIONS: readonly SegmentedToggleOption<ExpensePaidBy>[] = EXPENSE_PAID_BY_VALUES.map(
  (value) => ({
    value,
    label: EXPENSE_PAID_BY_LABELS[value],
    activeBackground: 'var(--color-primary-500)',
    activeShadow: 'none',
  }),
);

/** Visual novo: os cartões com explicação, no lugar da pílula e da frase embaixo dela. */
const CARD_HINTS: Readonly<Record<ExpensePaidBy, string>> = {
  COMPANY: 'Entra nas suas despesas',
  DRIVER: 'Não entra nas despesas',
  OWNER: 'Pago pelo dono do carro',
};
const CARDS: readonly OptionCard[] = EXPENSE_PAID_BY_VALUES.map((value) => ({
  value,
  label: EXPENSE_PAID_BY_LABELS[value],
  hint: CARD_HINTS[value],
}));

let nextId = 0;

/**
 * "Quem pagou? Locadora | Motorista | Dono" — a marcação de manutenção, sinistro e
 * multa (V123). Escreve direto no `FormControl` recebido.
 *
 * `text-base` nas opções: 16px é o piso para o iOS não dar zoom no foco.
 */
@Component({
  selector: 'app-paid-by-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup, SegmentedToggle],
  host: { class: 'block' },
  // Sem encapsulamento: as regras do tom `brand` alcançam o trilho do `app-segmented-toggle`
  // (outra view). Ficam presas à classe `paid-by-seg`, que só o tom `brand` usa.
  encapsulation: ViewEncapsulation.None,
  // Mesmos valores do `.rc-seg` do Novo aluguel (rental-create/cards/card-form.css):
  // três partes do mesmo tamanho, cantos de 12px no trilho e 9px na pílula.
  styles: `
    .paid-by-seg { display: block; }
    .paid-by-seg [role='radiogroup'] {
      display: grid; grid-template-columns: repeat(3, 1fr); width: 100%; border-radius: 12px; padding: 4px;
    }
    .paid-by-seg [role='radio'] { justify-content: center; border-radius: 9px; padding-inline: 4px; }
  `,
  template: `
    @if (next()) {
      <app-option-group data-testid="paid-by" [label]="labelledby() ? '' : 'Quem pagou?'" ariaLabel="Quem pagou?" testId="paid-by"
        [options]="cards" [columns]="3" [value]="[value()]" (valueChange)="pick($event)" />
    } @else {
      @if (!labelledby()) {
        <p class="block text-sm font-medium text-fg-soft mb-1.5" [id]="labelId">Quem pagou?</p>
      }
      @if (tone() === 'brand') {
        <app-segmented-toggle
          class="paid-by-seg"
          data-testid="paid-by"
          [options]="brandOptions"
          [value]="value()"
          [ariaLabelledby]="groupLabelledby()"
          containerClass="border border-edge-field"
          activeClass="text-white"
          inactiveClass="text-fg-muted hover:text-fg"
          textClass="text-base"
          (selectionChange)="select($event)"
        />
        <p class="text-sm text-fg-subtle mt-1">{{ hint() }}</p>
      } @else {
        <app-segmented-toggle
          class="w-full sm:w-auto"
          [options]="options"
          [value]="value()"
          [ariaLabelledby]="groupLabelledby()"
          activeClass="text-fg"
          textClass="text-base"
          (selectionChange)="select($event)"
        />
        <p class="text-xs text-fg-muted mt-1">{{ hint() }}</p>
      }
    }
  `,
})
export class PaidByField {
  readonly control = input.required<FormControl<ExpensePaidBy>>();
  /**
   * `neutral` (padrão) é o de sempre, usado em multa e sinistro. `brand` é o da manutenção
   * (canvas de 08/12): o seletor laranja da Frequência do Novo aluguel.
   */
  readonly tone = input<'neutral' | 'brand'>('neutral');
  /**
   * Id de um título que já diz "Quem pagou?" (o card da manutenção). Com ele, o rótulo
   * próprio some e o grupo é nomeado por esse título.
   */
  readonly labelledby = input<string | null>(null);

  protected readonly next = inject(UiNext).on;
  protected readonly cards = CARDS;
  protected readonly options = OPTIONS;
  protected readonly brandOptions = BRAND_OPTIONS;
  protected readonly labelId = `paid-by-label-${++nextId}`;
  protected readonly groupLabelledby = computed(() => this.labelledby() ?? this.labelId);

  protected readonly value = toSignal(
    toObservable(this.control).pipe(
      switchMap((c) => c.valueChanges.pipe(startWith(c.value))),
      map((v) => paidByOrDefault(v)),
    ),
    { initialValue: 'COMPANY' as ExpensePaidBy },
  );

  protected readonly hint = computed(() => {
    switch (this.value()) {
      case 'DRIVER':
        return 'Pago pelo motorista: não é descontado do faturamento da locadora.';
      case 'OWNER':
        return 'Pago pelo proprietário do veículo: não é descontado do faturamento da locadora.';
      default:
        return 'Pago pela locadora: entra como despesa no faturamento.';
    }
  });

  protected pick([chosen]: readonly string[]): void {
    if (chosen) this.select(chosen as ExpensePaidBy);
  }

  protected select(next: ExpensePaidBy): void {
    const control = this.control();
    if (control.value === next) return;
    control.setValue(next);
    control.markAsDirty();
    control.markAsTouched();
  }
}
