import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * O período com setas (anterior / seguinte), estilo iOS: o título novo desliza do lado de
 * onde veio (só transform/opacity; com movimento reduzido, troca sem movimento). Fora do
 * período atual aparece "Voltar para hoje".
 */
@Component({
  selector: 'app-period-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
    <div class="flex items-center gap-1 rounded-2xl bg-surface p-1" data-period-stepper>
      <button
        type="button"
        data-period-prev
        (click)="prev.emit()"
        [disabled]="!canPrev()"
        aria-label="Período anterior"
        class="press size-11 shrink-0 grid place-items-center rounded-xl text-fg-soft hover:bg-surface-muted
               disabled:opacity-35 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
      <div class="flex-1 min-w-0 text-center overflow-hidden" aria-live="polite">
        @for (k of [swapKey()]; track k) {
          <div class="period-swap" [style.--dir]="direction()">
            @if (titleAction(); as action) {
              <button
                type="button"
                data-period-edit
                [attr.aria-label]="title() + ', ' + action"
                aria-haspopup="dialog"
                (click)="titlePressed.emit()"
                class="press flex w-fit max-w-full mx-auto min-h-11 px-3 items-center justify-center gap-1.5 rounded-xl text-fg hover:bg-surface-muted
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
              >
                <span class="text-base font-semibold truncate tabular-nums" data-period-title>{{ title() }}</span>
                <svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            } @else {
              <p class="text-[15px] font-semibold text-fg truncate tabular-nums" data-period-title>{{ title() }}</p>
            }
            @if (isCurrent()) {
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
        class="press size-11 shrink-0 grid place-items-center rounded-xl text-fg-soft hover:bg-surface-muted
               disabled:opacity-35 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </button>
    </div>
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
}
