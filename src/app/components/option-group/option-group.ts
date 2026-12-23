import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
} from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { Icon } from '../core/icon/icon';
import { InfoTip } from '../info-tip/info-tip';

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
 * Escolha em cartões com explicação: "Tem data para devolver" / "Fica pelo menos até uma data". Uma
 * só (`radio`) ou várias (`multiple`, caixas quadradas), com controles NATIVOS: setas, Espaço e
 * leitor de tela são os do navegador. `value` é sempre a lista do que está marcado; com uma só, tem
 * no máximo um item. É a lista de cartões do `app-reason-picker` também.
 *
 * Visual novo: a marca é verde e o contorno acompanha; a cor não é o único sinal (a bolinha
 * preenche, a caixa ganha o visto). O "i" fica ao lado do rótulo, nunca dentro dele.
 */
@Component({
  selector: 'app-option-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, InfoTip],
  host: { class: 'block next:@container next:min-w-0' },
  template: `
    <fieldset
      class="next:min-w-0"
      [attr.role]="multiple() ? null : 'radiogroup'"
      [attr.aria-label]="label() ? null : ariaLabel()"
      [attr.aria-required]="required() && !multiple() ? 'true' : null"
      [attr.aria-invalid]="error() && !multiple() ? 'true' : null"
      [attr.aria-describedby]="describedBy()"
    >
      @if (label()) {
        <legend class="text-sm font-medium text-fg-muted next:text-fg-soft">
          {{ label() }}
          @if (required()) {
            <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
          }
        </legend>
      }
      @if (hint()) {
        <p class="text-sm text-fg-subtle" [id]="id + '-hint'">{{ hint() }}</p>
      }
      <div class="grid gap-2 next:gap-2.5" [class]="grid()" [class.mt-2]="label() || hint()">
        @for (o of options(); track o.value; let i = $index) {
          @let on = value().includes(o.value);
          <div
            class="contents next:relative next:flex next:flex-col next:rounded-inner next:border
                   next:transition-colors next:duration-change next:motion-reduce:transition-none"
            [class]="
              on ? 'next:border-emerald-700 next:dark:border-emerald-500' : 'next:border-edge-field'
            "
          >
            <label
              class="press flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5
                     transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-400
                     next:grid next:min-h-16 next:flex-1 next:grid-cols-[auto_minmax(0,1fr)]
                     next:rounded-inner next:border-0! next:bg-transparent! next:px-3.5 next:py-3 next:has-disabled:cursor-not-allowed next:has-disabled:opacity-50"
              [class]="
                on
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-500/10'
                  : 'border-edge hover:bg-canvas'
              "
              [class.next:content-center]="!o.hint"
              [class.next:pr-12]="o.tip"
              [attr.data-testid]="testId() + '-' + o.value"
            >
              <input
                #box
                [type]="multiple() ? 'checkbox' : 'radio'"
                class="mt-1 h-4 w-4 shrink-0 accent-primary-500 next:col-start-1
                       next:row-start-1 next:mt-0 next:size-6.5 next:appearance-none
                       next:border-2 next:border-edge-field next:outline-none"
                [class]="mark()"
                [name]="id"
                [value]="o.value"
                [checked]="on"
                [disabled]="!!o.disabled"
                (change)="pick(o.value, box.checked)"
              />
              @if (next() && multiple() && on) {
                <app-icon
                  name="check"
                  [size]="16"
                  class="pointer-events-none col-start-1 row-start-1 m-1.25 text-white dark:text-black"
                />
              }
              <span class="min-w-0 next:col-start-2">
                <span class="block text-base text-fg">{{ o.label }}</span>
                @if (o.hint) {
                  <span
                    class="block text-xs text-fg-subtle next:mt-0.5 next:text-sm next:text-fg-muted"
                    >{{ o.hint }}</span
                  >
                }
              </span>
            </label>
            @if (o.tip; as text) {
              <app-info-tip
                #info
                class="absolute! right-3"
                [class]="o.hint ? 'top-3.5' : 'top-5.25'"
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
    </fieldset>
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
  /** Quantas lado a lado quando há largura para isso; no celular, uma embaixo da outra. */
  readonly columns = input<1 | 2 | 3>(2);
  /** Começo do `data-testid` de cada cartão ("reason" dá "reason-OUTRO"). */
  readonly testId = input('option');

  protected readonly next = inject(UiNext).on;
  protected readonly id = `opt-${++nextId}`;

  /** Hoje a conta é pela largura da tela; no visual novo, pela do cartão em que o grupo está. */
  protected readonly grid = computed(() => {
    const columns = this.columns();
    if (!this.next()) return columns === 1 ? '' : 'sm:grid-cols-2';
    return { 1: '', 2: '@lg:grid-cols-2', 3: '@xl:grid-cols-3' }[columns];
  });
  protected readonly mark = computed(() =>
    this.multiple()
      ? 'next:rounded-lg next:checked:border-transparent next:checked:bg-emerald-700 next:dark:checked:bg-emerald-500'
      : 'next:rounded-full next:checked:border-8 next:checked:border-emerald-700 next:dark:checked:border-emerald-500',
  );
  protected readonly describedBy = computed(
    () =>
      [this.hint() && `${this.id}-hint`, this.error() && `${this.id}-err`]
        .filter(Boolean)
        .join(' ') || null,
  );

  protected pick(value: string, on: boolean): void {
    if (!this.multiple()) {
      this.value.set([value]);
      return;
    }
    const now = this.value();
    const order = this.options().map((o) => o.value);
    this.value.set(order.filter((v) => (v === value ? on : now.includes(v))));
  }
}
