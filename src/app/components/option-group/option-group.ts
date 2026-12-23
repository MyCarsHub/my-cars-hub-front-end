import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  input,
  model,
  viewChildren,
} from '@angular/core';

import { Icon } from '../core/icon/icon';
import { InfoTip } from '../info-tip/info-tip';
import { RovingChoice } from '../roving-focus/roving-focus';

let nextId = 0;

export interface OptionCard {
  readonly value: string;
  readonly label: string;
  /** O que acontece se a pessoa escolher esta. */
  readonly hint?: string;
  /** Explicação maior, atrás do "i". */
  readonly tip?: string;
  readonly disabled?: boolean;
}

/**
 * Escolha em blocos com explicação: "Tem data para devolver" / "Fica pelo menos até uma data". Uma
 * só (`radio`) ou várias (`multiple`, caixas quadradas). `value` é sempre a lista do que está
 * marcado; com uma só, tem no máximo um item. Peça só do visual novo.
 *
 * A marca é verde e o contorno acompanha; a cor não é o único sinal (a bolinha preenche, a caixa
 * ganha o visto). O "i" fica ao lado do botão, nunca dentro dele.
 */
@Component({
  selector: 'app-option-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, InfoTip],
  host: { class: '@container block min-w-0' },
  template: `
    @if (label()) {
      <p class="text-sm text-fg-soft" [id]="id">
        {{ label() }}
        @if (required()) {
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
        }
      </p>
    }
    @if (hint()) {
      <p class="text-sm text-fg-subtle" [id]="id + '-hint'">{{ hint() }}</p>
    }
    <div
      class="grid gap-2.5"
      [class]="grid()"
      [class.mt-2]="label() || hint()"
      [attr.role]="multiple() ? 'group' : 'radiogroup'"
      [attr.aria-labelledby]="label() ? id : null"
      [attr.aria-label]="label() ? null : ariaLabel()"
      [attr.aria-required]="required() && !multiple() ? 'true' : null"
      [attr.aria-invalid]="error() && !multiple() ? 'true' : null"
      [attr.aria-describedby]="describedBy()"
      (keydown)="onKeydown($event)"
      (focusin)="keyboard.onFocusIn($event)"
      (focusout)="keyboard.onFocusOut($event)"
    >
      @for (o of options(); track o.value; let i = $index) {
        @let on = value().includes(o.value);
        <div
          class="relative rounded-inner border transition-colors duration-change motion-reduce:transition-none"
          [class]="on ? 'border-emerald-700 dark:border-emerald-500' : 'border-edge-field'"
          [class.opacity-50]="o.disabled"
        >
          <button
            #item
            type="button"
            class="press flex min-h-16 w-full items-start gap-3 rounded-inner px-3.5 py-3 text-left
                   aria-disabled:cursor-not-allowed focus-visible:outline-2
                   focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            [class.pr-12]="o.tip"
            [attr.role]="multiple() ? 'checkbox' : 'radio'"
            [attr.aria-checked]="on"
            [attr.aria-disabled]="o.disabled ? 'true' : null"
            [attr.aria-labelledby]="id + '-l' + i"
            [attr.aria-describedby]="o.hint ? id + '-h' + i : null"
            [attr.tabindex]="multiple() || i === keyboard.index() ? 0 : -1"
            (click)="pick(o)"
          >
            <span
              class="grid size-6.5 shrink-0 place-items-center"
              [class]="mark(on)"
              aria-hidden="true"
            >
              @if (multiple() && on) {
                <app-icon name="check" [size]="16" />
              }
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-base text-fg" [id]="id + '-l' + i">{{ o.label }}</span>
              @if (o.hint) {
                <span class="mt-0.5 block text-sm text-fg-muted" [id]="id + '-h' + i">{{
                  o.hint
                }}</span>
              }
            </span>
          </button>
          @if (o.tip; as text) {
            <app-info-tip
              #info
              class="absolute! top-3.5 right-3"
              [label]="'Explicar ' + o.label"
              [controls]="id + '-t' + i"
            />
            <p
              class="px-3.5 pb-3 text-sm text-brand-blue-strong"
              [id]="id + '-t' + i"
              [hidden]="!info.expanded()"
            >
              {{ text }}
            </p>
          }
        </div>
      }
    </div>
    @if (error(); as message) {
      <p class="mt-1.5 text-sm text-danger-note" role="alert" [id]="id + '-err'">{{ message }}</p>
    }
  `,
})
export class OptionGroup {
  readonly options = input.required<readonly OptionCard[]>();
  readonly value = model<readonly string[]>([]);
  readonly multiple = input(false, { transform: booleanAttribute });
  readonly label = input('');
  /** Nome do grupo quando a tela já escreve o título em outro lugar. */
  readonly ariaLabel = input<string | null>(null);
  readonly hint = input('');
  readonly required = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  /** Quantas lado a lado quando o cartão tem largura para isso; no celular, uma embaixo da outra. */
  readonly columns = input<1 | 2 | 3>(2);

  protected readonly id = `opt-${++nextId}`;
  private readonly items = viewChildren<ElementRef<HTMLButtonElement>>('item');

  protected readonly grid = computed(
    () => ({ 1: '', 2: '@lg:grid-cols-2', 3: '@xl:grid-cols-3' })[this.columns()],
  );
  protected readonly describedBy = computed(
    () =>
      [this.hint() && `${this.id}-hint`, this.error() && `${this.id}-err`]
        .filter(Boolean)
        .join(' ') || null,
  );

  protected readonly keyboard = new RovingChoice<string>({
    options: this.options,
    value: computed(() => this.value()[0] ?? ''),
    items: this.items,
    choose: (value) => {
      const option = this.options().find((o) => o.value === value);
      if (option) this.pick(option);
    },
  });

  /** Caixas são paradas próprias do Tab, com o Espaço do navegador: setas são só da escolha única. */
  protected onKeydown(event: KeyboardEvent): void {
    const inOption = this.items().some((item) => item.nativeElement === event.target);
    if (!this.multiple() && inOption) this.keyboard.onKeydown(event);
  }

  protected pick(option: OptionCard): void {
    if (option.disabled) return;
    const now = this.value();
    if (!this.multiple()) {
      if (now[0] !== option.value) this.value.set([option.value]);
      return;
    }
    this.value.set(
      now.includes(option.value)
        ? now.filter((v) => v !== option.value)
        : this.options()
            .map((o) => o.value)
            .filter((v) => v === option.value || now.includes(v)),
    );
  }

  protected mark(on: boolean): string {
    if (this.multiple()) {
      return on ? 'rounded-lg bg-emerald-700 text-white' : 'rounded-lg border-2 border-edge-field';
    }
    return on
      ? 'rounded-full border-8 border-emerald-700 dark:border-emerald-500'
      : 'rounded-full border-2 border-edge-field';
  }
}
