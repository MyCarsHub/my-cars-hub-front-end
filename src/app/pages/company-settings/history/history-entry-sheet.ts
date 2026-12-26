import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import { HistoryChangeText, HistoryDisc } from './history-parts';
import { type HistoryRowView, changeView, momentOf, recordLink, whoName } from './history-view';

/** One act in full: who, with which access, when, each change, and the way to its record. */
@Component({
  selector: 'app-history-entry-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, HistoryChangeText, HistoryDisc, KvList, RouterLink, SheetAmount],
  template: `
    <app-bottom-sheet [title]="entry().action" [hideTitle]="true" (closed)="closed.emit()">
      <div class="grid justify-items-center gap-1 pb-4 text-center">
        <app-history-disc class="size-16!" [icon]="row().icon" [money]="row().money" />
        <p class="mt-2 text-2xl leading-tight tracking-tight text-fg" aria-hidden="true">
          {{ entry().action }}
        </p>
        @if (row().label; as label) {
          <p class="text-sm text-fg-muted wrap-anywhere" data-history-label>{{ label }}</p>
        }
        @if (entry().amountCents !== null) {
          <app-sheet-amount class="mt-1" [cents]="entry().amountCents ?? 0" />
        }
      </div>
      <dl appKvList dense class="rounded-3xl bg-canvas dark:bg-fg/[0.07]" data-history-facts>
        @for (fact of facts(); track fact.label) {
          <div>
            <dt>{{ fact.label }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        }
        @for (change of changes(); track $index) {
          <div data-history-change>
            <dt>{{ change.label }}</dt>
            <dd><app-history-change [change]="change" /></dd>
          </div>
        }
      </dl>
      @if (target(); as page) {
        <div sheetFooter class="pt-3">
          <a appButton="contrast" full data-history-record [routerLink]="page.link">{{
            page.words
          }}</a>
        </div>
      }
    </app-bottom-sheet>
  `,
})
export class HistoryEntrySheet {
  readonly row = input.required<HistoryRowView>();
  readonly closed = output<void>();

  protected readonly entry = computed(() => this.row().entry);
  protected readonly target = computed(() => recordLink(this.entry().record));

  /** One change with both values is "Antes" and "Depois"; more than one is told by its name. */
  private readonly single = computed(() => {
    const [only, second] = this.entry().changes;
    return only && !second && !only.hidden && only.from !== null && only.to !== null ? only : null;
  });

  protected readonly facts = computed(() => {
    const { who, occurredAt } = this.entry();
    const change = this.single();
    return [
      { label: 'Quem fez', value: whoName(who) },
      { label: 'Perfil', value: who.accessName },
      { label: 'Quando', value: momentOf(occurredAt)?.full ?? null },
      { label: 'Antes', value: change?.from ?? null },
      { label: 'Depois', value: change?.to ?? null },
    ].filter((fact) => fact.value !== null);
  });

  protected readonly changes = computed(() =>
    this.single()
      ? []
      : this.entry().changes.map((change) => {
          const view = changeView(change);
          // The name is already on the left of the line.
          return { ...view, words: view.words.replace(`${change.label}: `, '') };
        }),
  );
}
