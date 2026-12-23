import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { OptionGroup } from '../../option-group/option-group';

export interface ReasonOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * Motivo de LISTA FECHADA + observação opcional — o padrão das ações de admin
 * (regra da V45: a trilha guarda só o código; a nota livre fica fora dela).
 *
 * Reutilizável: `reason` e `note` são `model()`s, então funciona com
 * `[(reason)]`/`[(note)]` em qualquer formulário.
 * - os cartões são os do `app-option-group`;
 * - a observação some com `showNote=false`.
 */
@Component({
  selector: 'app-reason-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup],
  template: `
    <app-option-group
      data-testid="reason-picker"
      testId="reason"
      [label]="legend()"
      [options]="options()"
      [columns]="columns()"
      [value]="chosen()"
      (valueChange)="reason.set($event[0] ?? null)"
    />
    @if (showNote()) {
      <label class="mt-4 flex flex-col gap-1">
        <span class="text-sm font-medium text-fg-muted">Observação interna (opcional)</span>
        <textarea
          rows="2"
          maxlength="500"
          data-testid="reason-note"
          class="rounded-field border border-edge-field bg-surface px-3 py-2 text-base text-fg
                 focus:outline-none focus:ring-2 focus:ring-primary-400"
          [value]="note()"
          (input)="note.set($any($event.target).value)"
        ></textarea>
        <span class="flex justify-between gap-3 text-xs text-fg-subtle next:text-sm">
          <span>{{ noteHint() }}</span>
          @if (noteCounter()) {
            <span class="tabular-nums" data-testid="reason-note-count">{{ note().length }}/500</span>
          }
        </span>
      </label>
    }
  `,
})
export class ReasonPicker {
  readonly options = input.required<ReasonOption[]>();
  readonly legend = input('Motivo');
  readonly showNote = input(true);
  /** Mostra o contador "n/500" da observação (opt-in). */
  readonly noteCounter = input(false);
  /** Texto de apoio abaixo da observação. */
  readonly noteHint = input('Não vai para o cliente nem para a trilha de auditoria.');
  /** 2 (padrão) para rótulos curtos; 1 quando cada opção tem uma explicação longa. */
  readonly columns = input<1 | 2>(2);
  readonly reason = model<string | null>(null);
  readonly note = model('');

  protected readonly chosen = computed(() => {
    const reason = this.reason();
    return reason === null ? [] : [reason];
  });
}
