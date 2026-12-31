import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';

import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';

/** Um período da lista que o título abre, com `options`. */
export interface PeriodOption {
  readonly value: string;
  readonly label: string;
}

/**
 * O período com setas (anterior / seguinte), estilo iOS: o título novo desliza do lado de
 * onde veio (só transform/opacity; com movimento reduzido, troca sem movimento). Fora do
 * período atual aparece "Voltar para hoje".
 *
 * `pill` (visual novo): uma linha só, em pílula, e "Voltar para hoje" embaixo dela. Com `options` o
 * título é o próprio seletor do aparelho, para pular direto a um período (o atual é o primeiro).
 */
@Component({
  selector: 'app-period-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon],
  host: { class: 'block' },
  styles: `
    .period-swap { animation: period-swap 240ms cubic-bezier(0.2, 0.9, 0.3, 1) both; }
    @keyframes period-swap {
      from { opacity: 0; transform: translateX(calc(var(--dir, 0) * 14px)); }
      to { opacity: 1; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) { .period-swap { animation: none; } }
  `,
  template: `
    <div class="flex items-center bg-surface" [class]="pill() ? 'rounded-full' : 'gap-1 rounded-2xl p-1'" data-period-stepper>
      <button
        type="button"
        data-period-prev
        (click)="prev.emit()"
        [disabled]="!canPrev()"
        aria-label="Período anterior"
        class="press shrink-0 grid place-items-center text-fg-soft hover:bg-surface-muted
               disabled:opacity-35 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        [class]="arrow()"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
      <div class="flex-1 min-w-0 text-center overflow-hidden" [class]="plainPill() ? 'max-[379px]:-mx-2.5 pointer-events-none' : ''" aria-live="polite">
        @for (k of [swapKey()]; track k) {
          <div class="period-swap" [style.--dir]="direction()">
            @if (options(); as list) {
              <select
                #jump
                data-period-title
                aria-label="Período"
                (change)="picked.emit(jump.value)"
                class="block w-full min-h-12 p-0 appearance-none bg-transparent bg-none! text-base font-semibold text-fg text-center
                       [text-align-last:center] text-ellipsis tabular-nums cursor-pointer rounded-full
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
              >
                @for (o of list; track o.value) {
                  <option [value]="o.value" [selected]="o.value === swapKey()">{{ o.label }}</option>
                }
              </select>
            } @else if (titleAction(); as action) {
              <button
                type="button"
                data-period-edit
                [attr.aria-label]="title() + ', ' + action"
                aria-haspopup="dialog"
                (click)="titlePressed.emit()"
                class="press flex w-fit max-w-full mx-auto min-h-11 px-3 items-center justify-center gap-1.5 rounded-xl text-fg hover:bg-surface-muted
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
              >
                @if (pill() && detail()) { <app-icon class="mr-1" name="calendar" [size]="20" /> }
                <span class="min-w-0">
                  <span class="block text-base font-semibold tabular-nums" [class]="titleFit()" data-period-title>{{ title() }}</span>
                  @if (pill() && detail()) { <span class="block text-sm text-fg-muted" data-period-detail>{{ detail() }}</span> }
                </span>
                <svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            } @else {
              <p class="text-base font-semibold text-fg tabular-nums" [class]="titleFit()" data-period-title>{{ title() }}</p>
            }
            @if (pill()) {
              @if (detail() && !titleAction() && !options()) { <p class="pb-1 text-sm text-fg-muted" data-period-detail>{{ detail() }}</p> }
            } @else if (isCurrent()) {
              <p class="text-xs text-fg-subtle">{{ currentLabel() }}</p>
            } @else if (canGoCurrent()) {
              <button
                type="button"
                data-period-today
                (click)="current.emit()"
                class="min-h-6 text-xs font-semibold text-primary-700 dark:text-primary-400 rounded
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              >Voltar para hoje</button>
            }
          </div>
        }
      </div>
      <button
        type="button"
        data-period-next
        (click)="next.emit()"
        [disabled]="!canNext()"
        aria-label="Próximo período"
        class="press shrink-0 grid place-items-center text-fg-soft hover:bg-surface-muted
               disabled:opacity-35 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        [class]="arrow()"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </button>
    </div>
    @if (pill() && !options() && !isCurrent() && canGoCurrent()) {
      <button type="button" appButton="contrast" small class="mt-3" data-period-today (click)="current.emit()">Voltar para hoje</button>
    }
  `,
})
export class PeriodStepper {
  readonly title = input.required<string>();
  /** Muda quando o período muda: refaz a entrada do título. */
  readonly swapKey = input.required<string | null>();
  readonly isCurrent = input(false);
  readonly currentLabel = input('Período atual');
  readonly canGoCurrent = input(true);
  readonly canPrev = input(true);
  readonly canNext = input(true);
  /** +1 avançou (entra pela direita), -1 voltou, 0 sem deslocamento. */
  readonly direction = input(0);
  readonly prev = output<void>();
  readonly next = output<void>();
  readonly current = output<void>();
  /** O que o título faz ("mudar datas"): com ele o título vira botão, com a seta para baixo. */
  readonly titleAction = input<string | null>(null);
  readonly titlePressed = output<void>();
  readonly pill = input(false, { transform: booleanAttribute });
  /** Uma linha pequena sob o título da pílula ("Repasse semanal", "Datas escolhidas"). */
  readonly detail = input<string | null>(null);
  /** Os períodos que o título oferece; o mostrado (`swapKey`) precisa estar entre eles. */
  readonly options = input<readonly PeriodOption[] | null>(null);
  readonly picked = output<string>();

  /** On the narrowest phones the month takes the empty edge of the arrows instead of losing its end. */
  protected readonly plainPill = computed(() => this.pill() && !this.options() && !this.titleAction());
  /** Na pílula o período nunca é cortado: num celular estreito desce para a segunda linha. */
  protected readonly titleFit = computed(() => (this.pill() ? 'text-balance leading-5 pt-1' : 'truncate'));
  protected readonly arrow = computed(() =>
    this.pill() ? 'h-12 w-11 rounded-full' : 'size-11 rounded-xl',
  );
}
