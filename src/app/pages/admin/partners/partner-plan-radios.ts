import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { PartnerPlanOption } from './partner-copy';

let nextGroup = 0;

/**
 * Escolha do plano do parceiro (canvas Parceiros 3, 4 e 6): um cartão por plano com o rádio e
 * "Até N veículos". São rádios nativos dentro de `fieldset`: setas, espaço e leitor de tela já
 * funcionam sem roteiro próprio. O plano atual ganha a etiqueta "Plano atual".
 */
@Component({
  selector: 'app-partner-plan-radios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <fieldset class="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" data-testid="partner-plan-radios">
      <legend class="mb-1.5 p-0 text-sm text-fg-muted">Plano</legend>
      @if (options().length === 0) {
        <p class="m-0 text-sm text-fg-subtle" data-testid="partner-plans-loading">Carregando os planos…</p>
      }
      <div class="flex flex-col gap-2">
        @for (option of options(); track option.code) {
          <label
            class="press flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 bg-surface px-3 py-2.5
                   has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-400"
            [class]="option.code === value() ? 'border-primary-500' : 'border-edge-field'"
            [attr.data-testid]="'partner-plan-' + option.tier"
          >
            <input
              type="radio"
              class="peer sr-only"
              [name]="group"
              [value]="option.code"
              [checked]="option.code === value()"
              [disabled]="disabled()"
              (change)="valueChange.emit(option.code)"
            />
            <span
              class="grid size-5 shrink-0 place-items-center rounded-full border-2"
              [class]="option.code === value() ? 'border-primary-500' : 'border-edge-field'"
              aria-hidden="true"
            >
              @if (option.code === value()) {
                <i class="block size-2.5 rounded-full bg-primary-500"></i>
              }
            </span>
            <span class="flex min-w-0 flex-1 flex-col">
              <b class="text-base font-semibold text-fg">{{ option.name }}</b>
              <span class="text-sm text-fg-subtle">{{ option.hint }}</span>
            </span>
            @if (option.code === current()) {
              <span class="shrink-0 text-xs font-semibold text-fg-subtle" data-testid="partner-plan-current">Plano atual</span>
            }
          </label>
        }
      </div>
    </fieldset>
  `,
})
export class PartnerPlanRadios {
  readonly options = input.required<readonly PartnerPlanOption[]>();
  readonly value = input.required<string>();
  /** Código do plano em vigor (Trocar plano); vazio em "Tornar parceiro". */
  readonly current = input('');
  readonly disabled = input(false);
  readonly valueChange = output<string>();

  protected readonly group = `partner-plan-${++nextGroup}`;
}
