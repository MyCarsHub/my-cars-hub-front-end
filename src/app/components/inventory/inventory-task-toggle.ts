import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * «Criar uma tarefa em Anotações para repor «Macaco»», com a linha de vínculo embaixo. A
 * caixinha é azul como as tarefas de Anotações; o alvo é a linha inteira (≥ 44px).
 */
@Component({
  selector: 'app-inventory-task-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styles: `
    .tick { stroke-dasharray: 24; stroke-dashoffset: 24; transition: stroke-dashoffset 120ms ease-out; }
    input:checked + svg .tick { stroke-dashoffset: 0; transition: stroke-dashoffset 240ms 60ms cubic-bezier(0.65, 0, 0.35, 1); }
    @media (prefers-reduced-motion: reduce) { .tick, input:checked + svg .tick { transition: none; } }
  `,
  template: `
    <label class="flex min-h-11 cursor-pointer items-start gap-3 py-1" data-inventory-task>
      <span class="relative mt-px inline-grid size-6 shrink-0 place-items-center">
        <input
          type="checkbox"
          class="peer m-0 size-6 cursor-pointer appearance-none rounded-lg bg-canvas transition-colors duration-150
                 checked:bg-rental-action-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [checked]="checked()"
          [disabled]="disabled()"
          (change)="onChange($event)"
          data-inventory-task-input
        />
        <svg class="pointer-events-none absolute size-3.5 text-rental-action-700" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path class="tick" d="M5 12l5 5l10 -10" />
        </svg>
      </span>
      <span class="min-w-0 text-[15px] leading-snug text-fg [text-wrap:pretty]">
        {{ label() }}
        <small class="mt-1 block text-xs text-fg-subtle">{{ hint() }}</small>
      </span>
    </label>
  `,
})
export class InventoryTaskToggle {
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  readonly checked = input(true);
  readonly disabled = input(false);
  readonly checkedChange = output<boolean>();

  protected onChange(event: Event): void {
    this.checkedChange.emit((event.target as HTMLInputElement).checked);
  }
}
