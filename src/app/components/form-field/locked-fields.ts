import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { KvList } from '../core/kv-list/kv-list';

export interface LockedRow {
  readonly label: string;
  readonly value: string;
}

/** A group of fields that this access reads, with the reason. `null` = the fields are free. */
export interface FieldsLock {
  readonly rows: readonly LockedRow[];
  readonly why: string;
}

/** In place of a value that the server left out: absent is not the same as empty. */
export const UNSEEN_VALUE = 'Seu acesso não mostra';

/** One line under the values: who may change them. The server refuses with the same reason. */
export const LOCKED_WHY = {
  expenses: 'Só quem pode mexer em gastos muda isto.',
  charges: 'Só quem pode mexer em cobranças muda isto.',
  payouts: 'Só quem pode mexer em repasses troca o proprietário.',
} as const;

/**
 * The fields of a form that the access of the person does not change: read as text, never as an
 * input that the server would refuse. The form keeps the stored values and sends them back equal.
 */
@Component({
  selector: 'app-locked-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KvList],
  host: { class: 'block', 'data-locked': '' },
  template: `
    <dl appKvList flush dense>
      @for (row of rows(); track $index) {
        <div><dt class="min-w-0! wrap-anywhere">{{ row.label }}</dt><dd class="wrap-anywhere">{{ row.value }}</dd></div>
      }
    </dl>
    <p class="mt-2 text-sm text-fg-muted text-pretty">{{ why() }}</p>
  `,
})
export class LockedFields {
  readonly rows = input.required<readonly LockedRow[]>();
  readonly why = input.required<string>();
}
