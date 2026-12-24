import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { SegmentedTabs } from '../../../components/core/segmented-tabs/segmented-tabs';
import { DayChoice } from '../../../components/day-choice/day-choice';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { AmountBox } from '../../../components/owner-payouts/amount-box';
import { RIDE_APPS, RIDE_APP_LABEL, appLabel, expenseLabel } from '../driver-finance.calc';
import type { LedgerType, RideApp } from '../driver-finance.types';
import { type DetailField, LedgerEntryState, odometerHint } from '../ledger-entry-state';

/**
 * The launch popup in the new look: the drawing of "Lançar ganho" and "Lançar custo", with the day
 * of the entry. It only draws `LedgerEntryState`, which `LedgerEntrySheet` provides to both looks.
 */
@Component({
  selector: 'app-ledger-entry-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    AlertBanner,
    AmountBox,
    BannerInView,
    BottomSheet,
    Button,
    DataListMenuItem,
    DayChoice,
    FieldBox,
    FieldControl,
    FilterChipGroup,
    FormField,
    Icon,
    SegmentedTabs,
  ],
  template: `
    @for (opening of sheets(); track opening) {
      <app-bottom-sheet size="lg" [title]="title()" [busy]="entry.busy()" (closed)="gone()">
        @if (entry.editing()) {
          <div sheetTools class="contents">
            <app-actions-menu
              class="-mt-1.5"
              strong
              label="Mais ações do lançamento"
              [heading]="title()"
            >
              <button
                type="button"
                dataListMenuItem="danger"
                data-action="remove"
                (click)="entry.askRemove()"
              >
                <app-icon name="trash" [size]="24" /> Excluir {{ income() ? 'ganho' : 'custo' }}
              </button>
            </app-actions-menu>
          </div>
        }
        <form
          id="ledger-entry-form"
          novalidate
          class="grid gap-6"
          data-entry
          (submit)="$event.preventDefault(); entry.save()"
        >
          @if (!entry.editing()) {
            <app-segmented-tabs
              ariaLabel="Tipo de lançamento"
              [options]="types"
              [value]="entry.type()"
              (selected)="entry.setType($event)"
            />
          }
          @if (entry.serverError(); as message) {
            <app-alert-banner [appInView]="entry.lost()" variant="error" [message]="message">
              @if (entry.lost()) {
                <button
                  type="button"
                  data-action="check"
                  class="mt-1 flex min-h-11 w-fit cursor-pointer items-center rounded font-semibold underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
                  (click)="entry.check()"
                >
                  Conferir os lançamentos
                </button>
              }
            </app-alert-banner>
          }

          <section class="grid gap-5">
            <h3 class="m-0 text-lg/6 font-medium text-fg">
              {{ income() ? 'Quanto você ganhou' : 'Quanto você gastou' }}
            </h3>
            <app-amount-box
              label="Valor"
              [amount]="entry.amount()"
              [error]="entry.amountError()"
              (amountChange)="setAmount($event)"
            />
            <div>
              <p class="mt-0 mb-1.5 text-sm font-medium text-fg-soft" id="ledger-kind">
                {{ income() ? 'App' : 'Com o quê' }}
                @if (!income()) {
                  <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
                }
              </p>
              @if (income()) {
                <app-filter-chip-group
                  ariaLabelledby="ledger-kind"
                  [options]="apps()"
                  [value]="entry.app()"
                  (selectionChange)="entry.app.set($event)"
                />
              } @else {
                <app-filter-chip-group
                  ariaLabelledby="ledger-kind"
                  [options]="categories()"
                  [value]="entry.category()"
                  (selectionChange)="entry.category.set($event)"
                />
              }
            </div>
            <app-day-choice
              label="Que dia foi?"
              [value]="entry.date()"
              [min]="entry.oldest()"
              [max]="entry.today()"
              (valueChange)="entry.picked.set($event)"
            />
          </section>

          <section class="grid gap-5">
            <div>
              <h3 class="m-0 text-lg/6 font-medium text-fg">
                {{ income() ? 'As corridas' : 'O carro' }}
              </h3>
              <p class="mt-1 mb-0 text-sm/5 text-pretty text-fg-muted">
                {{
                  income()
                    ? 'Opcional. É daqui que sai o seu ganho por hora e por km.'
                    : 'Opcional. Com o km, você vê o custo de cada quilômetro.'
                }}
              </p>
            </div>
            @if (income()) {
              <div class="grid grid-cols-3 gap-3">
                @for (f of details; track f.key) {
                  <app-form-field
                    [label]="f.label"
                    [controlId]="'ledger-' + f.key"
                    [error]="entry.detailErrors()[f.key]"
                  >
                    <input
                      appFieldControl
                      autocomplete="off"
                      placeholder="0"
                      [attr.data-field]="f.key"
                      [attr.inputmode]="f.mode"
                      [class]="field"
                      [value]="entry.details()[f.key]"
                      #box
                      (input)="
                        entry.setDetail(f.key, box.value); box.value = entry.details()[f.key]
                      "
                    />
                  </app-form-field>
                }
              </div>
              <app-form-field label="Observação" controlId="ledger-notes">
                <input
                  appFieldControl
                  autocomplete="off"
                  maxlength="200"
                  placeholder="Ex.: corrida em dinheiro"
                  [class]="field"
                  [value]="entry.notes()"
                  #note
                  (input)="entry.notes.set(note.value)"
                />
              </app-form-field>
            } @else {
              <app-form-field
                label="Km atual do carro"
                controlId="ledger-odometer"
                [hint]="hint()"
                [error]="entry.odometerError()"
              >
                <app-field-box suffix="km">
                  <input
                    appFieldControl
                    autocomplete="off"
                    inputmode="numeric"
                    placeholder="Ex.: 48320"
                    [class]="field"
                    [value]="entry.odometer()"
                    #km
                    (input)="entry.setOdometer(km.value); km.value = entry.odometer()"
                  />
                </app-field-box>
              </app-form-field>
            }
          </section>
        </form>

        <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
          <button
            type="button"
            appButton="neutral"
            full
            class="max-md:hidden!"
            (click)="sheet()?.requestClose()"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="ledger-entry-form"
            appButton
            full
            data-action="save"
            [phase]="entry.busy() && !entry.confirming() ? 'busy' : 'idle'"
          >
            Salvar
          </button>
        </div>
      </app-bottom-sheet>
    }
  `,
})
export class LedgerEntryForm {
  protected readonly entry = inject(LedgerEntryState);
  readonly lastOdometer = input<number | null | undefined>(null);

  protected readonly sheet = viewChild(BottomSheet);
  /**
   * None or one: the opening on screen. It outlives `entry.open` by its way out, and an opening
   * asked for meanwhile takes its place with a sheet of its own.
   */
  protected readonly sheets = signal<readonly number[]>([]);

  protected readonly types: readonly { value: LedgerType; label: string; testId: string }[] = [
    { value: 'INCOME', label: 'Ganho', testId: 'entry-INCOME' },
    { value: 'EXPENSE', label: 'Custo', testId: 'entry-EXPENSE' },
  ];
  protected readonly details: readonly { key: DetailField; label: string; mode: string }[] = [
    { key: 'rides', label: 'Corridas', mode: 'numeric' },
    { key: 'hours', label: 'Horas', mode: 'decimal' },
    { key: 'km', label: 'Km', mode: 'numeric' },
  ];
  protected readonly field =
    'w-full border bg-surface-muted px-4 text-fg tabular-nums placeholder:text-fg-faint ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

  protected readonly income = computed(() => this.entry.type() === 'INCOME');
  protected readonly title = computed(() => {
    const noun = this.income() ? 'ganho' : 'custo';
    return this.entry.editing() ? `Editar ${noun}` : `Lançar ${noun}`;
  });
  protected readonly apps = computed(() => {
    const options: { value: RideApp | null; label: string; testId: string }[] = RIDE_APPS.map(
      (app) => ({ value: app, label: RIDE_APP_LABEL[app], testId: `app-${app}` }),
    );
    // Saved without app: it stays so, and the driver sees that it is.
    if (this.entry.editing()?.type === 'INCOME' && this.entry.editing()?.app === null) {
      options.push({ value: null, label: appLabel(null), testId: 'app-none' });
    }
    return options;
  });
  protected readonly categories = computed(() =>
    this.entry
      .categoryChips()
      .map((c) => ({ value: c, label: expenseLabel(c), testId: `category-${c}` })),
  );
  protected readonly hint = computed(() => odometerHint(this.lastOdometer()));

  constructor() {
    effect(() => {
      const open = this.entry.open();
      const opening = this.entry.opening();
      untracked(() => {
        if (open) this.sheets.set([opening]);
        else this.sheet()?.requestClose(true);
      });
    });
  }

  protected setAmount(text: string): void {
    this.entry.amount.set(text);
    this.entry.amountError.set(null);
  }

  protected gone(): void {
    this.sheets.set([]);
    this.entry.close();
  }
}
