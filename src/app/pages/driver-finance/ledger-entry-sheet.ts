import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { UiNext } from '../../services/ui-next.service';
import { applyPtBrMoneyMask } from '../../utils/ptbr-money-mask';
import { unbrokenMoney } from '../../utils/unbroken-money';
import { MembersSheet } from '../company-settings/members/members-sheet';
import { ArrowSelect } from './arrow-select';
import { RIDE_APPS, RIDE_APP_LABEL, appLabel, brl, ddmmyyyy, expenseLabel } from './driver-finance.calc';
import { LedgerItem, LedgerType } from './driver-finance.types';
import { DetailField, LedgerEntryState, odometerHint } from './ledger-entry-state';
import { LedgerEntryForm } from './money/ledger-entry-form';

const CHIP =
  'min-h-11 px-4 rounded-full border text-sm font-medium cursor-pointer transition-colors ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';
const CHIP_ON = `${CHIP} bg-primary-500 border-primary-500 text-white`;
const CHIP_OFF = `${CHIP} bg-surface border-edge text-fg-soft hover:bg-surface-muted`;

/**
 * The launch popup of the driver's finance screens — "Novo ganho", "Novo custo", the
 * Dashboard's «Lançar» (with the Ganho/Custo tabs) and the edit of any row, which opens
 * this same popup with «Excluir» as the secondary destructive action.
 *
 * Bottom sheet on phones, 480px modal from `sm` (the shell is `MembersSheet`, which brings
 * the focus trap, Escape and the scroll lock). Focus lands on Valor, the only required
 * field, so "Lançar → valor → Salvar" is three touches.
 *
 * What is typed and saved lives in `LedgerEntryState`; the new look draws it in `LedgerEntryForm`.
 */
@Component({
  selector: 'app-ledger-entry-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MembersSheet, AlertBanner, BannerInView, ArrowSelect, ConfirmDialog, LedgerEntryForm],
  providers: [LedgerEntryState],
  template: `
    @if (next()) {
      <app-ledger-entry-form [lastOdometer]="lastOdometer()" />
    } @else {
    <app-members-sheet
      size="form"
      [open]="entry.open()"
      [title]="title()"
      [subtitle]="subtitle()"
      (closed)="entry.close()"
    >
      @if (entry.showTabs()) {
        <div role="tablist" aria-label="Tipo de lançamento" appArrowSelect
          class="mx-4 sm:mx-6 mt-1 mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1">
          <button type="button" role="tab" id="ledger-tab-INCOME" data-tab="INCOME"
            aria-controls="ledger-entry-form" [attr.aria-selected]="entry.type() === 'INCOME'"
            [attr.tabindex]="entry.type() === 'INCOME' ? 0 : -1" (click)="entry.setType('INCOME')"
            [class]="entry.type() === 'INCOME' ? tabOn : tabOff">Ganho</button>
          <button type="button" role="tab" id="ledger-tab-EXPENSE" data-tab="EXPENSE"
            aria-controls="ledger-entry-form" [attr.aria-selected]="entry.type() === 'EXPENSE'"
            [attr.tabindex]="entry.type() === 'EXPENSE' ? 0 : -1" (click)="entry.setType('EXPENSE')"
            [class]="entry.type() === 'EXPENSE' ? tabOn : tabOff">Custo</button>
        </div>
      }
      <form
        id="ledger-entry-form"
        novalidate
        [attr.role]="entry.showTabs() ? 'tabpanel' : null"
        [attr.aria-labelledby]="entry.showTabs() ? 'ledger-tab-' + entry.type() : null"
        (submit)="$event.preventDefault(); entry.save()"
        class="px-4 sm:px-6 pt-1 pb-4 flex flex-col gap-5"
      >
        @if (entry.serverError(); as message) {
          <app-alert-banner [appInView]="entry.lost()" variant="error" [message]="message">
            @if (entry.lost()) {
              <button type="button" data-action="check" (click)="entry.check()"
                class="mt-1 flex min-h-11 w-fit items-center font-semibold underline underline-offset-4 rounded
                       cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-current">
                Conferir os lançamentos
              </button>
            }
          </app-alert-banner>
        }

        <div class="flex flex-col gap-2">
          <label for="ledger-amount" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">
            Valor
          </label>
          <input
            id="ledger-amount"
            data-field="amount"
            inputmode="decimal"
            autocomplete="off"
            placeholder="R$ 0,00"
            [value]="entry.amount()"
            (input)="onAmount($event)"
            [attr.aria-invalid]="entry.amountError() ? 'true' : null"
            [attr.aria-describedby]="entry.amountError() ? 'ledger-amount-error' : null"
            class="min-h-14 w-full rounded-xl border bg-surface px-4 text-2xl font-semibold tabular-nums
                   text-fg placeholder:text-fg-faint focus:outline-none
                   focus-visible:ring-2 focus-visible:ring-primary-500"
            [class]="entry.amountError() ? 'border-rose-400' : 'border-edge-field'"
          />
          @if (entry.amountError(); as message) {
            <span id="ledger-amount-error" class="text-xs text-rose-700 dark:text-rose-300" role="alert">{{ message }}</span>
          }
        </div>

        @if (entry.type() === 'INCOME') {
          <div class="flex flex-col gap-2">
            <span id="ledger-app-label" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">App</span>
            <div role="radiogroup" aria-labelledby="ledger-app-label" appArrowSelect class="flex flex-wrap gap-2">
              @for (a of apps; track a; let first = $first) {
                <button type="button" role="radio" [attr.data-app]="a"
                  [attr.aria-checked]="entry.app() === a" (click)="entry.app.set(a)"
                  [attr.tabindex]="entry.app() === a || (entry.app() === null && first) ? 0 : -1"
                  [class]="entry.app() === a ? chipOn : chipOff">{{ appLabels[a] }}</button>
              }
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            @for (f of detailFields; track f.key) {
              <div class="flex flex-col gap-2 min-w-0">
                <label [for]="'ledger-' + f.key" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">{{ f.label }}</label>
                <input [id]="'ledger-' + f.key" [attr.data-field]="f.key" [attr.inputmode]="f.mode" placeholder="0"
                  [value]="entry.details()[f.key]" (input)="entry.setDetail(f.key, text($event))"
                  [attr.aria-invalid]="entry.detailErrors()[f.key] ? 'true' : null"
                  [attr.aria-describedby]="entry.detailErrors()[f.key] ? 'ledger-' + f.key + '-error' : null"
                  [class]="inputClass + (entry.detailErrors()[f.key] ? ' border-rose-400' : ' border-edge-field')" />
                @if (entry.detailErrors()[f.key]; as message) {
                  <span [id]="'ledger-' + f.key + '-error'" role="alert" class="text-xs text-rose-700 dark:text-rose-300">{{ message }}</span>
                }
              </div>
            }
          </div>
          <div class="flex flex-col gap-2">
            <label for="ledger-notes" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">
              Observação (opcional)
            </label>
            <input id="ledger-notes" maxlength="200" placeholder="Ex.: corrida paga em dinheiro"
              [value]="entry.notes()" (input)="entry.notes.set(text($event))" [class]="inputClass + ' border-edge-field'" />
          </div>
        } @else {
          <div class="flex flex-col gap-2">
            <span id="ledger-cat-label" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">Categoria</span>
            <div role="radiogroup" aria-labelledby="ledger-cat-label" appArrowSelect class="flex flex-wrap gap-2">
              @for (c of entry.categoryChips(); track c) {
                <button type="button" role="radio" [attr.data-category]="c"
                  [attr.aria-checked]="entry.category() === c" (click)="entry.category.set(c)"
                  [attr.tabindex]="entry.category() === c ? 0 : -1"
                  [class]="entry.category() === c ? chipOn : chipOff">{{ label(c) }}</button>
              }
            </div>
          </div>
          <div class="flex flex-col gap-2">
            <label for="ledger-odometer" class="text-xs font-medium uppercase tracking-wide text-fg-subtle">
              Km atual do carro
            </label>
            <input id="ledger-odometer" inputmode="numeric" placeholder="Ex.: 48.320"
              [attr.aria-describedby]="entry.odometerError() ? 'ledger-odometer-error ledger-odometer-hint' : 'ledger-odometer-hint'"
              [attr.aria-invalid]="entry.odometerError() ? 'true' : null" [value]="entry.odometer()"
              (input)="entry.setOdometer(text($event))"
              [class]="inputClass + (entry.odometerError() ? ' border-rose-400' : ' border-edge-field')" />
            @if (entry.odometerError(); as message) {
              <span id="ledger-odometer-error" role="alert" class="text-xs text-rose-700 dark:text-rose-300">{{ message }}</span>
            }
            <span id="ledger-odometer-hint" class="text-xs text-fg-subtle">{{ odometerHint() }}</span>
          </div>
        }
      </form>

      <div sheetFooter
        class="border-t border-edge-soft px-4 sm:px-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] flex flex-col gap-2">
        @if (entry.editing()) {
          <button type="button" data-action="remove" (click)="entry.askRemove()" [disabled]="entry.busy()"
            class="self-start min-h-11 px-1 text-sm font-semibold text-rose-700 dark:text-rose-300 cursor-pointer
                   hover:underline disabled:opacity-60 focus:outline-none focus-visible:ring-2
                   focus-visible:ring-rose-500 rounded">
            {{ entry.type() === 'INCOME' ? 'Excluir ganho' : 'Excluir custo' }}
          </button>
        }
        <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" (click)="entry.close()"
            class="min-h-11 w-full sm:w-auto px-5 rounded-xl border border-edge-strong bg-surface text-sm
                   font-semibold text-fg-body hover:bg-surface-muted cursor-pointer focus:outline-none
                   focus-visible:ring-2 focus-visible:ring-neutral-400 dark:focus-visible:ring-neutral-500">
            Cancelar
          </button>
          <button type="submit" form="ledger-entry-form" data-action="save" [disabled]="entry.busy()"
            class="min-h-11 w-full sm:w-auto px-6 rounded-xl bg-primary-500 text-sm font-semibold text-white
                   hover:bg-primary-600 cursor-pointer disabled:opacity-60 focus:outline-none
                   focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2">
            {{ saveLabel() }}
          </button>
        </div>
      </div>
    </app-members-sheet>
    }
    <app-confirm-dialog
      [open]="entry.confirming()"
      [title]="removeTitle()"
      [message]="removeText()"
      [confirmLabel]="entry.busy() ? 'Excluindo…' : 'Excluir'"
      [cancelLabel]="entry.lost() ? 'Conferir' : 'Voltar'"
      variant="danger"
      [busy]="entry.busy()"
      (confirmed)="entry.remove()"
      (cancelled)="entry.keep()"
    />
  `,
})
export class LedgerEntrySheet {
  protected readonly entry = inject(LedgerEntryState);
  protected readonly next = inject(UiNext).on;

  /** Highest odometer in what the page loaded — the "Último registro" hint. */
  /** `null` = the driver never wrote one down; `undefined` = the page does not know. */
  readonly lastOdometer = input<number | null | undefined>(null);

  readonly saved = output<{ item: LedgerItem; created: boolean }>();
  readonly removed = output<string>();
  /** A write whose answer got lost: the page reads its entries again. */
  readonly check = output<void>();

  protected readonly apps = RIDE_APPS;
  protected readonly appLabels = RIDE_APP_LABEL;
  protected readonly label = expenseLabel;
  protected readonly chipOn = CHIP_ON;
  protected readonly chipOff = CHIP_OFF;
  protected readonly detailFields: readonly { key: DetailField; label: string; mode: string }[] = [
    { key: 'rides', label: 'Corridas', mode: 'numeric' },
    { key: 'hours', label: 'Horas', mode: 'decimal' },
    { key: 'km', label: 'Km', mode: 'numeric' },
  ];
  protected readonly tabOn =
    'min-h-11 rounded-lg bg-surface text-sm font-semibold text-fg shadow-sm cursor-pointer ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';
  protected readonly tabOff =
    'min-h-11 rounded-lg text-sm font-semibold text-fg-muted cursor-pointer hover:text-fg ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';
  protected readonly inputClass =
    'min-h-12 w-full rounded-xl border bg-surface px-3 text-base text-fg-body ' +
    'placeholder:text-fg-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

  constructor() {
    this.entry.done.pipe(takeUntilDestroyed()).subscribe((done) => {
      if (done.kind === 'check') this.check.emit();
      else if (done.kind === 'removed') this.removed.emit(done.id);
      else this.saved.emit({ item: done.item, created: done.created });
    });
  }

  protected readonly title = computed(() => {
    if (this.entry.showTabs()) return 'Lançar';
    const edit = this.entry.editing() !== null;
    if (this.entry.type() === 'INCOME') return edit ? 'Editar ganho' : 'Novo ganho';
    return edit ? 'Editar custo' : 'Novo custo';
  });

  protected readonly subtitle = computed(() => {
    const date = this.entry.date();
    return date === this.entry.today() ? `Hoje, ${ddmmyyyy(date)}` : ddmmyyyy(date);
  });

  protected readonly saveLabel = computed(() => {
    if (!this.entry.showTabs()) return 'Salvar';
    return this.entry.type() === 'INCOME' ? 'Salvar ganho' : 'Salvar custo';
  });

  protected readonly odometerHint = computed(() => odometerHint(this.lastOdometer()));

  protected readonly removeTitle = computed(() =>
    this.entry.type() === 'INCOME' ? 'Excluir este ganho?' : 'Excluir este custo?',
  );
  /** A refused delete is said here: the question stays open, over whatever is under it. */
  protected readonly removeText = computed(() => {
    const failed = this.entry.serverError();
    if (failed) return failed;
    const item = this.entry.editing();
    if (!item) return '';
    const name = item.type === 'INCOME' ? appLabel(item.app) : expenseLabel(item.category);
    return unbrokenMoney(
      `${name}, ${brl(item.amount)}, em ${ddmmyyyy(item.date)}. Os totais mudam e não dá para desfazer.`,
    );
  });

  openCreate(type: LedgerType, withTabs = false): void {
    this.entry.openCreate(type, withTabs);
  }

  openEdit(item: LedgerItem): void {
    this.entry.openEdit(item);
  }

  /** From the menu of a row: asks, and deletes on "Excluir". */
  askRemove(item: LedgerItem): void {
    this.entry.askRemove(item);
  }

  protected onAmount(event: Event): void {
    this.entry.amount.set(applyPtBrMoneyMask(event, this.entry.amount()).value);
    this.entry.amountError.set(null);
  }

  protected text(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
