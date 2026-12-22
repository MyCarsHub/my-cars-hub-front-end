import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { formatBrl } from '../../../pipes/brl.pipe';
import { UiNext } from '../../../services/ui-next.service';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Button } from '../button/button';
import { DIALOG_ANIMATIONS } from '../overlay/dialog-animations';
import { SheetAmount } from '../sheet-amount/sheet-amount';

/**
 * Reusable "mark as paid" dialog with a date picker + amount readout.
 * Not a variant of {@link ConfirmDialog} because that one is text-only —
 * this one has a real form control.
 */
@Component({
  selector: 'app-mark-paid-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mark-paid-dialog.html',
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  imports: [BottomSheet, Button, NgTemplateOutlet, SheetAmount],
  animations: DIALOG_ANIMATIONS,
})
export class MarkPaidDialog {
  open = input.required<boolean>();
  title = input<string>('Marcar como paga');
  amountCents = input<number>(0);
  entityLabel = input<string>('');

  /** Optional lower bound (yyyy-MM-dd). Undefined = no min. */
  minDate = input<string | undefined>(undefined);
  /** Optional upper bound (yyyy-MM-dd). Defaults to today. */
  maxDate = input<string | undefined>(undefined);
  /** Optional default value (yyyy-MM-dd). Defaults to today. */
  defaultDate = input<string | undefined>(undefined);

  busy = input<boolean>(false);

  confirmed = output<string>();
  cancelled = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly _today = todayIso();
  protected readonly selectedDate = signal<string>(this._today);

  protected readonly effectiveMax = computed(() => this.maxDate() ?? this._today);
  protected readonly effectiveMin = computed(() => this.minDate() ?? '');
  protected readonly formattedAmount = computed(() => formatBrl(this.amountCents()));

  constructor() {
    // Reset the picker every time the dialog re-opens so the user always starts
    // from `defaultDate` (or today), not from whatever they typed last time.
    effect(() => {
      if (this.open()) {
        this.selectedDate.set(this.defaultDate() ?? this._today);
      }
    });
  }

  protected onDateInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.selectedDate.set(value);
  }

  protected onConfirm(): void {
    if (this.busy()) return;
    const value = this.selectedDate();
    if (!value) return;
    // Clamp against max (browser natives sometimes let you type past max).
    const max = this.effectiveMax();
    const min = this.effectiveMin();
    let clamped = value;
    if (max && clamped > max) clamped = max;
    if (min && clamped < min) clamped = min;
    this.confirmed.emit(clamped);
  }

  protected onCancel(): void {
    if (this.busy()) return;
    this.cancelled.emit();
  }

  protected onEscape(event: Event): void {
    // No visual novo o Esc é da folha, que avisa quando sai.
    if (this.next() || !this.open() || this.busy()) return;
    event.preventDefault();
    this.cancelled.emit();
  }
}

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
