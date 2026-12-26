import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, inject, input } from '@angular/core';

import { UiNext } from '../../../services/ui-next.service';
import { ActionsMenu } from '../../core/actions-menu/actions-menu';
import { Icon } from '../../core/icon/icon';
import type { DataListRowView } from './data-list-column';

/**
 * The inside of one phone row of `app-data-list`. The `<li>` itself (box, motion, click) belongs to
 * the list. Today: a card with the title and every value under its header. New look: picture,
 * title with the amount beside it, a running line, then what is left under its header.
 */
@Component({
  selector: 'li[dataListCard]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, Icon, NgTemplateOutlet],
  template: `
    @if (next()) {
      @if (picture(); as tpl) {
        <div class="mr-3.5 shrink-0" data-row-picture>
          <ng-container
            [ngTemplateOutlet]="tpl"
            [ngTemplateOutletContext]="{ $implicit: view().row, card: true }"
          />
        </div>
      }
      <div class="min-w-0 grow self-baseline">
        <!-- The title keeps two fifths of the line: a value longer than the rest goes below it. -->
        <div class="flex flex-wrap items-start justify-between gap-x-3 pt-1">
          <div class="min-w-0 flex-1 basis-2/5 text-base/5.5 font-semibold text-fg">
            <ng-container
              [ngTemplateOutlet]="cell()"
              [ngTemplateOutletContext]="{ $implicit: view().title, row: view().row, card: true }"
            />
          </div>
          @for (c of view().end; track c.column.key) {
            <div
              data-card-end
              class="max-w-full text-base/5.5 font-semibold text-fg tabular-nums whitespace-nowrap"
            >
              <span class="sr-only">{{ c.column.header }}: </span>
              <ng-container
                [ngTemplateOutlet]="cell()"
                [ngTemplateOutletContext]="{ $implicit: c, row: view().row, card: true }"
              />
            </div>
          }
        </div>
        @for (c of view().below; track c.column.key) {
          <div data-card-below class="mt-1.5 text-sm/5 text-fg-body [overflow-wrap:anywhere]">
            <ng-container
              [ngTemplateOutlet]="cell()"
              [ngTemplateOutletContext]="{ $implicit: c, row: view().row, card: true }"
            />
          </div>
        }
        @if (view().line.length) {
          <!-- The menu only takes the first line: this one uses the width under it. -->
          <div
            data-card-line
            [class.-mr-8]="menu() && view().hasActions"
            class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm/5 text-fg-subtle"
          >
            @for (c of view().line; track c.column.key) {
              <span class="min-w-0 [overflow-wrap:anywhere]">
                @if (c.column.cardLabel; as label) {
                  {{ label }}
                }
                <ng-container
                  [ngTemplateOutlet]="cell()"
                  [ngTemplateOutletContext]="{ $implicit: c, row: view().row, card: true }"
                />
              </span>
            }
          </div>
        }
        <ng-container [ngTemplateOutlet]="pairs" />
      </div>
      @if (menu() && view().hasActions) {
        <!-- The dots sit on the first line of the title, whatever its height (some titles are 44px
             links): the empty before: is a line of text in the middle of the button, and the two
             columns share one baseline. -->
        <div
          data-card-menu
          class="flex items-center shrink-0 self-baseline -mt-2.5 -mr-3
                 before:w-0 before:text-base before:whitespace-pre before:content-['_']"
        >
          <ng-container [ngTemplateOutlet]="kebab" />
        </div>
      } @else if (chevron()) {
        <span class="-mr-1 mt-0.5 shrink-0 text-fg-subtle"><app-icon name="chevron-right" [size]="20" /></span>
      }
    } @else {
      <div class="flex items-start justify-between gap-2 min-w-0">
        <div class="min-w-0 font-semibold text-fg">
          <ng-container
            [ngTemplateOutlet]="cell()"
            [ngTemplateOutletContext]="{ $implicit: view().title, row: view().row, card: true }"
          />
        </div>
        <ng-container [ngTemplateOutlet]="kebab" />
      </div>
      <ng-container [ngTemplateOutlet]="pairs" />
    }

    <ng-template #kebab>
      @if (menu(); as items) {
        @if (view().hasActions) {
          <app-actions-menu
            #kebabMenu
            [cover]="view().menuHeader?.cover ?? null"
            [coverPicture]="picture()"
            [coverRow]="view().row"
            [label]="view().actionsLabel"
            [heading]="view().menuHeader?.heading ?? null"
            [subtitle]="view().menuHeader?.subtitle ?? null"
            [photo]="view().menuHeader?.photo ?? null"
          >
            <ng-container
              [ngTemplateOutlet]="items"
              [ngTemplateOutletContext]="{ $implicit: view().row, opened: kebabMenu.opened() }"
            />
          </app-actions-menu>
        }
      }
    </ng-template>

    <ng-template #pairs>
      @if (view().rest.length) {
        <dl class="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          @for (c of view().rest; track c.column.key) {
            <div class="min-w-0">
              <dt class="text-xs text-fg-subtle">{{ c.column.header }}</dt>
              <!-- Wraps, never cuts: a clipped "Locadoras e motori" hid the value on the
                   phone (visual 18/11). overflow-hidden only guards a nowrap child. -->
              <dd
                class="text-fg-body overflow-hidden break-words [overflow-wrap:anywhere]"
                [class.tabular-nums]="c.column.end"
              >
                <ng-container
                  [ngTemplateOutlet]="cell()"
                  [ngTemplateOutletContext]="{ $implicit: c, row: view().row, card: true }"
                />
              </dd>
            </div>
          }
        </dl>
      }
    </ng-template>
  `,
})
export class DataListCard {
  readonly view = input.required<DataListRowView>({ alias: 'dataListCard' });
  /** Draws one cell of any column (chip, custom template or text). */
  readonly cell = input.required<TemplateRef<unknown>>();
  readonly picture = input<TemplateRef<{ $implicit: unknown; card?: boolean }> | null>(null);
  readonly menu = input<TemplateRef<{ $implicit: unknown; opened?: boolean }> | null>(null);

  /** A row that opens and has no kebab ends in an arrow. */
  readonly chevron = input(false);

  protected readonly next = inject(UiNext).on;
}
