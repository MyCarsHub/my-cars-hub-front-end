import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { formatBRL } from '../../types/dashboard.types';
import { PaintedCard } from '../core/painted-card/painted-card';

/**
 * A prévia do back: quanto fica o repasse e quanto era antes. A tela não faz a conta. Curta de
 * propósito: mora no rodapé fixo da folha, sempre à vista; os detalhes ficam no corpo.
 *
 * No visual novo é o cartão branco da folha: `[previewTop]` é o que entra no repasse, e o resto
 * projetado são as frases embaixo do total.
 */
@Component({
  selector: 'app-payout-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PaintedCard],
  host: { class: 'block', 'aria-live': 'polite' },
  template: `
    @if (next()) {
    <app-painted-card tone="white">
      <div class="flex flex-col gap-0.5 transition-opacity duration-change" [class.opacity-60]="loading()"
        [attr.aria-busy]="loading()" data-payout-preview>
        <ng-content select="[previewTop]" />
        <p class="flex items-baseline justify-between gap-3 text-sm text-black/70">
          <span>Total a repassar</span>
          @if (before(); as b) { <span class="tabular-nums" data-preview-before>Antes {{ b }}</span> }
        </p>
        <p class="text-figure tabular-nums" data-preview-total>{{ total() }}</p>
        <div class="text-sm text-black/70 text-pretty tabular-nums empty:hidden"><ng-content /></div>
      </div>
    </app-painted-card>
    } @else {
    <div class="rounded-2xl bg-emerald-700 text-white px-4 py-3.5 transition-opacity duration-150" [class.opacity-60]="loading()"
      [attr.aria-busy]="loading()" data-payout-preview>
      <div class="flex items-baseline justify-between gap-3">
        <span class="text-sm">Total a repassar</span>
        <span class="text-xl font-bold tabular-nums" data-preview-total>{{ total() }}</span>
      </div>
      @if (before(); as b) {
        <p class="mt-0.5 text-sm text-right tabular-nums" data-preview-before>Antes {{ b }}</p>
      }
    </div>
    }
  `,
})
export class PayoutPreview {
  protected readonly next = inject(UiNext).on;
  readonly totalCents = input.required<number | null>();
  readonly previousCents = input<number | null>(null);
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
