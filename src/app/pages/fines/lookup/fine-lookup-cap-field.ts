import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { brlFromCents } from '../../../utils/fine-display';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';

/**
 * "Limite de gasto por mês" na folha "Configurar a busca de multas" (canvas "Multas:
 * redesenho (15/12)", `MultRedConfigurar`): sempre à vista, sem o "Avançado" escondido. O valor
 * vem preenchido com o gravado (R$ 50,00 por padrão no servidor). Só o dono abre a folha.
 */
@Component({
  selector: 'app-fine-lookup-cap-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <label for="fine-lookup-cap" class="block text-[15px] font-semibold text-fg mb-2">
      Limite de gasto por mês
    </label>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div
        class="flex items-center gap-2 w-40 min-h-[50px] px-4 rounded-xl border bg-surface-muted
               focus-within:ring-2 focus-within:ring-primary-600"
        [class]="error() ? 'border-red-500' : 'border-edge-field'"
      >
        <span class="text-base text-fg-subtle" aria-hidden="true">R$</span>
        <input
          id="fine-lookup-cap"
          [attr.data-autofocus]="autofocus() ? '' : null"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          class="w-full min-w-0 bg-transparent text-base text-fg-body outline-none tabular-nums"
          [value]="text()"
          [disabled]="disabled()"
          [attr.aria-invalid]="error() ? 'true' : null"
          aria-describedby="fine-lookup-cap-hint"
          (input)="onInput($event)"
        />
      </div>
      <p id="fine-lookup-cap-hint" class="m-0 text-sm text-fg-subtle" data-cap-hint>{{ hint() }}</p>
    </div>
    @if (error(); as err) {
      <p class="mt-1.5 text-sm text-red-700 dark:text-red-300" role="alert" data-cap-error>{{ err }}</p>
    }
  `,
})
export class FineLookupCapField {
  readonly maxCents = input.required<number>();
  readonly disabled = input(false);
  readonly error = input<string | null>(null);
  /** "Mudar o limite" / "Aumentar o limite": a folha abre com o foco aqui (`data-autofocus`). */
  readonly autofocus = input(false);
  /** O texto do campo (pt-BR, com vírgula); a folha valida e converte ao salvar. */
  readonly text = model.required<string>();

  protected readonly hint = computed(
    () => `até ${brlFromCents(this.maxCents())}. Só conta busca cobrada.`,
  );

  protected onInput(event: Event): void {
    this.text.set(applyPtBrMoneyMask(event, this.text()).value);
  }
}
