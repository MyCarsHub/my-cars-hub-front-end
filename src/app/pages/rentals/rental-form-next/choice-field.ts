import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { SegmentedToggle, SegmentedToggleOption } from '../../../components/segmented-toggle/segmented-toggle';

/**
 * Uma escolha curta do aluguel ("Por dia, Por semana, Por mês") como campo do formulário. Travada, só
 * mostra o que está valendo: o seletor não tem estado desativado.
 */
@Component({
  selector: 'app-rf-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldControl, FormField, SegmentedToggle],
  host: { class: 'block min-w-0' },
  template: `
    <app-form-field [label]="label()" [controlId]="controlId()" [required]="required()" [tip]="tip()">
      @if (locked()) {
        <input
          appFieldControl
          disabled
          class="w-full border bg-transparent px-4 text-fg disabled:opacity-60"
          [value]="current()"
        />
      } @else {
        <app-segmented-toggle
          field
          [id]="controlId()"
          [options]="options()"
          [value]="value()"
          [ariaLabel]="label()"
          (selectionChange)="choose($event)"
        />
      }
    </app-form-field>
  `,
})
export class ChoiceField<T> {
  readonly label = input.required<string>();
  readonly controlId = input.required<string>();
  readonly options = input.required<readonly SegmentedToggleOption<T>[]>();
  readonly value = input.required<T>();
  readonly tip = input('');
  readonly required = input(false);
  readonly locked = input(false);

  /** Só quando muda: tocar na escolhida não é uma troca. */
  readonly picked = output<T>();

  protected readonly current = computed(
    () => this.options().find((o) => o.value === this.value())?.label ?? '',
  );

  protected choose(value: T): void {
    if (value !== this.value()) this.picked.emit(value);
  }
}
