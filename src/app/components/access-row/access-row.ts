import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { Icon } from '../core/icon/icon';
import type { IconName } from '../core/icon/icon-set';
import { SegmentedToggle, SegmentedToggleOption } from '../segmented-toggle/segmented-toggle';

let nextId = 0;

/** O que a pessoa convidada faz numa parte do app. */
export type AccessLevel = 'NONE' | 'VIEW' | 'EDIT';

const LEVELS: readonly SegmentedToggleOption<AccessLevel>[] = [
  { value: 'NONE', label: 'Não vê' },
  { value: 'VIEW', label: 'Só vê' },
  { value: 'EDIT', label: 'Pode mexer' },
];

/** O círculo do ícone repete o acesso em cor; quem diz é o texto ao lado. */
const DISC: Record<AccessLevel, string> = {
  NONE: 'border border-edge-field text-fg-muted',
  VIEW: 'bg-brand-blue text-on-brand-blue',
  EDIT: 'bg-emerald-700 text-white',
};

/**
 * Uma parte do app no convite da equipe: fechada diz o acesso ("Só vê"); aberta, mostra a escolha
 * "Não vê / Só vê / Pode mexer" e o que a tela projetar embaixo (as `app-switch-row` daquela
 * parte). `[canEdit]="false"` para o que só se lê, como Relatórios. Peça só do visual novo.
 */
@Component({
  selector: 'app-access-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, SegmentedToggle],
  host: { class: 'block' },
  template: `
    <button
      type="button"
      class="flex min-h-16 w-full items-center gap-3 rounded-inner py-2 text-left
             focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="expanded() ? id : null"
      (click)="expanded.set(!expanded())"
    >
      <span
        class="inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors"
        [class]="disc()"
      >
        <app-icon [name]="icon()" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-base font-medium text-fg" [id]="id + '-label'">{{ label() }}</span>
        <span class="block text-sm text-fg-subtle" data-testid="access-state">{{
          stateText()
        }}</span>
      </span>
      <app-icon
        name="chevron-down"
        class="text-fg-subtle transition-transform duration-change ease-ios motion-reduce:transition-none"
        [class.rotate-180]="expanded()"
        [size]="20"
      />
    </button>
    @if (expanded()) {
      <div [id]="id" class="space-y-2 pt-1 pb-3">
        <app-segmented-toggle
          class="w-full"
          containerClass="w-full [&>button]:grow [&>button]:basis-0 [&>button]:px-2"
          [options]="levels()"
          [value]="value()"
          [ariaLabelledby]="id + '-label'"
          (selectionChange)="value.set($event)"
        />
        <ng-content />
      </div>
    }
  `,
})
export class AccessRow {
  readonly icon = input.required<IconName>();
  readonly label = input.required<string>();
  readonly value = model<AccessLevel>('NONE');
  readonly canEdit = input(true);
  readonly expanded = model(false);

  protected readonly id = `access-row-${++nextId}`;
  protected readonly levels = computed(() =>
    this.canEdit() ? LEVELS : LEVELS.filter((level) => level.value !== 'EDIT'),
  );
  protected readonly stateText = computed(
    () => LEVELS.find((level) => level.value === this.value())?.label ?? '',
  );
  protected readonly disc = computed(() => DISC[this.value()]);
}
