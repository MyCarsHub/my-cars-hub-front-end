import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { brlFromCents } from '../../../utils/fine-display';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';
import { capSummary } from './fine-lookup-copy';

/**
 * FEAT-0617 — "Avançado", no fim da folha "Com que frequência buscar" (decisão do dono de
 * 14/12). Fechado, diz o limite de gasto do "Buscar agora"; aberto, deixa mudar. O valor
 * vem preenchido com o gravado (R$ 50,00 por padrão no servidor): nenhuma decisão obrigatória.
 */
@Component({
  selector: 'app-fine-lookup-advanced',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <button
      type="button"
      data-lookup-advanced
      class="flex items-center gap-3 w-full min-h-[56px] py-2.5 text-left rounded-xl
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      [attr.aria-expanded]="open()"
      aria-controls="fine-lookup-advanced-body"
      (click)="open.set(!open())"
    >
      <span class="grid place-items-center size-8 rounded-lg bg-surface-sunken text-fg flex-none" aria-hidden="true">
        <svg class="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg>
      </span>
      <span class="flex-1 min-w-0">
        <b class="block font-semibold text-fg text-[15.5px]">Avançado</b>
        <small class="block text-sm text-fg-muted mt-px">{{ summary() }}</small>
      </span>
      <svg class="size-[18px] text-fg-faint flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        @if (open()) {
          <polyline points="18 15 12 9 6 15" />
        } @else {
          <polyline points="6 9 12 15 18 9" />
        }
      </svg>
    </button>

    @if (open()) {
      <div id="fine-lookup-advanced-body" class="pt-2">
        <label for="fine-lookup-cap" class="block text-sm font-medium text-fg-soft mb-1.5">
          Limite de gasto por mês com Buscar agora
        </label>
        <div
          class="flex items-center gap-2 min-h-[50px] px-4 rounded-xl border bg-surface-muted
                 focus-within:ring-2 focus-within:ring-primary-600"
          [class]="error() ? 'border-red-500' : 'border-edge-field'"
        >
          <span class="text-base text-fg-subtle" aria-hidden="true">R$</span>
          <input
            id="fine-lookup-cap"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            class="w-full min-w-0 bg-transparent text-base text-fg-body outline-none"
            [value]="text()"
            [disabled]="disabled()"
            [attr.aria-invalid]="error() ? 'true' : null"
            aria-describedby="fine-lookup-cap-hint"
            (input)="onInput($event)"
          />
        </div>
        <p id="fine-lookup-cap-hint" class="mt-1.5 text-sm text-fg-subtle" data-cap-hint>{{ hint() }}</p>
        @if (error(); as err) {
          <p class="mt-1 text-sm text-red-700 dark:text-red-300" role="alert" data-cap-error>{{ err }}</p>
        }
      </div>
    }
  `,
})
export class FineLookupAdvanced {
  /** O limite gravado, em centavos: o resumo do botão fechado. */
  readonly capCents = input.required<number>();
  readonly maxCents = input.required<number>();
  readonly disabled = input(false);
  readonly error = input<string | null>(null);
  readonly open = model(false);
  /** O texto do campo (pt-BR, com vírgula); a folha valida e converte ao salvar. */
  readonly text = model.required<string>();

  protected readonly summary = computed(() => capSummary(this.capCents()));
  protected readonly hint = computed(
    () =>
      'Quando o gasto chegar nele, o Buscar agora para até o mês virar. A busca automática continua. ' +
      `Pode ir até ${brlFromCents(this.maxCents())}.`,
  );

  protected onInput(event: Event): void {
    this.text.set(applyPtBrMoneyMask(event, this.text()).value);
  }
}
