import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { monthOf, monthTitle } from '../../../utils/expenses-view';
import { ListGroup } from '../list-group/list-group';

/** Um mês da lista: chave `yyyy-MM` (ou `null` para o que não tem data) e os itens dele. */
export interface MonthBucket<T> {
  readonly month: string | null;
  readonly items: readonly T[];
}

const MONTH_KEY = /^\d{4}-\d{2}$/;

let nextId = 0;

/**
 * Agrupa por mês, do mais novo para o mais antigo, mantendo a ordem de chegada dentro de
 * cada mês. Lê só `yyyy-MM` do texto ISO, sem `Date`, para o fuso não mudar o mês de um
 * item do dia 1º. Item sem data válida vai para um grupo `null`, por último.
 */
export function groupByMonth<T>(
  items: readonly T[],
  dateOf: (item: T) => string | null | undefined,
): MonthBucket<T>[] {
  const buckets = new Map<string | null, T[]>();
  for (const item of items) {
    const raw = dateOf(item);
    const key = raw ? monthOf(raw) : null;
    const month = key && MONTH_KEY.test(key) ? key : null;
    const list = buckets.get(month);
    if (list) list.push(item);
    else buckets.set(month, [item]);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b.localeCompare(a)))
    .map(([month, list]) => ({ month, items: list }));
}

/**
 * Um mês de uma lista agrupada por mês ("Dezembro de 2026" e, à direita, o total do mês),
 * com as linhas projetadas no cartão. É um `app-list-group` com o título formatado: as
 * linhas continuam sendo `appListRow`, sem separador entre elas.
 */
@Component({
  selector: 'app-month-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup],
  host: { class: 'block min-w-0' },
  template: `
    <app-list-group
      [heading]="heading()"
      [headingId]="headingId"
      [flat]="flat()"
      role="group"
      [attr.aria-labelledby]="headingId"
    >
      @if (note(); as text) {
        <span groupNote class="px-1.5 pb-2 text-sm text-fg-subtle tabular-nums" data-note>
          {{ text }}
        </span>
      }
      <ng-content />
    </app-list-group>
  `,
})
export class MonthGroup {
  /** `yyyy-MM` (ou uma data ISO inteira); `null` vira "Sem data". */
  readonly month = input.required<string | null>();
  /** Resumo do mês à direita do título, como o total ("R$ 423,63"). */
  readonly note = input<string | null>(null);
  readonly flat = input(false, { transform: booleanAttribute });

  protected readonly headingId = `month-group-${nextId++}`;

  protected readonly heading = computed(() => {
    const raw = this.month();
    const key = raw ? monthOf(raw) : null;
    return key && MONTH_KEY.test(key) ? monthTitle(key) : 'Sem data';
  });
}
