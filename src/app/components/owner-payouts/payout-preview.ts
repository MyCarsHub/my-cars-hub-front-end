import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatBRL } from '../../types/dashboard.types';

/** A prévia do back: quanto fica o repasse e quanto era antes. A tela não faz a conta. */
@Component({
  selector: 'app-payout-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'aria-live': 'polite' },
  template: `
    <div class="rounded-2xl bg-emerald-700 text-white px-4 py-3.5 transition-opacity duration-150" [class.opacity-60]="loading()"
      [attr.aria-busy]="loading()" data-payout-preview>
      <div class="flex items-baseline justify-between gap-3">
        <span class="text-sm">Total a repassar</span>
        <span class="text-xl font-bold tabular-nums" data-preview-total>{{ total() }}</span>
      </div>
      @if (before(); as b) {
        <p class="mt-0.5 text-sm text-right tabular-nums" data-preview-before>Antes {{ b }}</p>
      }
      @for (line of lines(); track line) {
        <p class="mt-1 text-sm text-pretty tabular-nums" data-preview-line>{{ line }}</p>
      }
    </div>
  `,
})
export class PayoutPreview {
  readonly totalCents = input.required<number | null>();
  readonly previousCents = input<number | null>(null);
  readonly lines = input<readonly string[]>([]);
  readonly loading = input(false);

  protected readonly total = computed(() => {
    const cents = this.totalCents();
    return cents === null ? 'Calculando…' : formatBRL(cents);
  });
  protected readonly before = computed(() => {
    const cents = this.previousCents();
    return cents === null || cents === this.totalCents() ? null : formatBRL(cents);
  });
}
