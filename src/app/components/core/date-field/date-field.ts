import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { mediaQuerySignal } from '../../../utils/viewport';
import { CalendarField } from '../../calendar-field/calendar-field';
import { Icon } from '../icon/icon';

let nextId = 0;

/** Hoje (yyyy-MM-dd) no fuso do negócio — o mesmo "hoje" que o backend usa. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  // en-CA formata como yyyy-MM-dd.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Campo de UMA data (yyyy-MM-dd), reutilizável. `value` é `model()` — use `[(value)]`.
 *
 * - `<input type="date">` nativo: o seletor do iOS/Android de graça, teclado e leitor de tela;
 * - 16px e alvo de 48px (abaixo de 16px o iOS dá zoom no foco);
 * - `min`/`max` limitam o seletor; fora deles o campo mostra o erro em texto e
 *   `valid` (sinal público) fica falso — quem usa decide o botão de confirmar.
 * - visual novo no celular: o mesmo campo abre o nosso calendário na folha; no computador continua
 *   o nativo, onde dá para digitar a data. O `*` aparece sempre: vazia, a data é um erro.
 */
@Component({
  selector: 'app-date-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarField, Icon],
  host: { class: 'next:block' },
  template: `
    @if (inSheet()) {
      <app-calendar-field
        [testId]="testId()"
        [label]="label()"
        [required]="required()"
        [disabled]="disabled()"
        [min]="min()"
        [max]="max()"
        [hint]="hint()"
        [error]="error()"
        [clearable]="true"
        [(value)]="value"
        (closed)="left.emit()"
      />
    } @else {
    <label class="flex flex-col gap-1 next:gap-1.5" [attr.for]="fieldId()">
      <span class="text-sm font-medium text-fg-muted next:font-normal next:text-fg-soft"
        >{{ label()
        }}@if (required()) {<span class="hidden text-primary-700 dark:text-primary-400 next:inline" aria-hidden="true">
          *</span
        >}</span
      >
      <span class="contents next:relative next:block">
      <input
        #typed
        type="date"
        [id]="fieldId()"
        [attr.data-testid]="testId()"
        class="min-h-12 w-full sm:max-w-xs next:sm:max-w-none rounded-field border bg-surface px-3 text-base text-fg tabular-nums
               focus:outline-none focus:ring-2 focus:ring-primary-400
               next:bg-[var(--field-fill,var(--color-surface))] next:disabled:cursor-not-allowed next:disabled:opacity-60
               next:h-12 next:align-top next:px-4 next:pr-3.5 next:[&::-webkit-calendar-picker-indicator]:opacity-0"
        [class]="(error() ? 'border-rose-500 next:border-rose-400 ' : 'border-edge-field ') + ink()"
        [disabled]="disabled()"
        [attr.min]="min()"
        [attr.max]="max()"
        [attr.aria-invalid]="error() ? true : null"
        [attr.aria-describedby]="id + '-help'"
        (input)="value.set(typed.value); look(typed)"
        (focus)="focused.set(true)"
        (blur)="focused.set(false); look(typed); left.emit()"
      />
      @if (next()) {
        @if (blank()) {
          <span
            class="pointer-events-none absolute inset-0 flex items-center border border-transparent px-4 text-base text-fg-faint"
            [class.opacity-60]="disabled()"
            aria-hidden="true"
            data-date-blank
            >dd/mm/aaaa</span
          >
        }
        <!-- Por cima do indicador do navegador, que continua recebendo o toque. -->
        <app-icon
          name="calendar"
          class="pointer-events-none absolute inset-y-0 right-3.5 items-center text-fg-muted"
        />
      }
      </span>
      <span [id]="id + '-help'" class="text-xs next:text-sm next:empty:hidden" [attr.role]="message() ? 'alert' : null" [class]="error() ? 'text-rose-700 dark:text-rose-300' : 'text-fg-subtle'"
            data-testid="date-field-help">{{ error() ?? hint() }}</span>
    </label>
    }
  `,
})
export class DateField {
  readonly label = input.required<string>();
  readonly hint = input<string>('');
  /** yyyy-MM-dd */
  readonly min = input<string | null>(null);
  /** yyyy-MM-dd */
  readonly max = input<string | null>(null);
  readonly value = model('');
  /** `false` = a data pode ficar vazia; só vale com `message`, quem cobra a data é o próprio campo. */
  readonly required = input(true);
  readonly disabled = input(false);
  readonly testId = input('date-field-input');
  /** O id do campo de digitar; sozinho ele ganha um. */
  readonly controlId = input('');
  /**
   * O erro de quem valida por fora (o `app-form-date`, com o `FormControl`): texto, ou `null` = sem
   * erro. Sem esta entrada o campo valida a si mesmo.
   */
  readonly message = input<string | null>();
  /** Saiu do campo ou fechou o calendário. */
  readonly left = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly wide = mediaQuerySignal('(min-width: 64rem)');
  protected readonly inSheet = computed(() => this.next() && !this.wide());
  protected readonly id = `date-field-${++nextId}`;
  protected readonly fieldId = computed(() => this.controlId() || this.id);
  private readonly typed = viewChild<ElementRef<HTMLInputElement>>('typed');

  protected readonly focused = signal(false);
  private readonly halfTyped = signal(false);

  /** Vazia e parada: o Safari pintaria a data de hoje ali, e ela passaria por preenchida. */
  protected readonly blank = computed(
    () => this.next() && !this.value() && !this.halfTyped() && (!this.focused() || this.disabled()),
  );

  /** O texto do navegador: escondido na vazia (o Firefox só obedece à cor), legível na travada com data. */
  protected readonly ink = computed(() => {
    if (this.blank())
      return 'next:[&::-webkit-datetime-edit]:opacity-0 next:[-webkit-text-fill-color:transparent]';
    return this.value() ? 'next:disabled:[-webkit-text-fill-color:var(--color-fg)]' : '';
  });

  /** Mensagem de erro, ou null. Comparação de texto: yyyy-MM-dd ordena como data. */
  readonly error = computed<string | null>(() => {
    const given = this.message();
    if (given !== undefined) return given;
    const v = this.value();
    if (!v) return 'Informe a data.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Data inválida.';
    const max = this.max();
    const min = this.min();
    if (max && v > max) return 'A data não pode ser depois de ' + br(max) + '.';
    if (min && v < min) return 'A data não pode ser antes de ' + br(min) + '.';
    return null;
  });

  readonly valid = computed(() => this.error() === null);

  constructor() {
    // Só escreve o que veio de fora: reescrever o vazio enquanto se digita apagaria a data inteira
    // quando a pessoa apaga só o dia.
    afterRenderEffect(() => {
      const input = this.typed()?.nativeElement;
      const value = this.value();
      if (!input || input.value === value) return;
      input.value = value;
      this.halfTyped.set(false);
    });
  }

  /** Dia sem mês ou ano: o valor é vazio, mas há o que mostrar. */
  protected look(input: HTMLInputElement): void {
    this.halfTyped.set(input.validity.badInput);
  }
}

function br(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
