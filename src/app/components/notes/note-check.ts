import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/**
 * Círculo de concluir (Lembretes do iOS). Vazio = pendente; verde com o visto = feita.
 * Ao marcar, o círculo enche com uma mola curta e o visto se desenha; desmarcar só esmaece.
 * 44px de alvo com 24px de círculo. Movimento reduzido: troca direta, sem mola nem traço.
 */
@Component({
  selector: 'app-note-check',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  styles: `
    .ring {
      transition-property: background-color, border-color, transform;
      transition-duration: 180ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .is-done.pop .ring { animation: nc-pop 360ms cubic-bezier(0.34, 1.56, 0.64, 1); }
    .tick { stroke-dasharray: 16; stroke-dashoffset: 16; transition: stroke-dashoffset 120ms ease-out; }
    .is-done .tick { stroke-dashoffset: 0; transition: stroke-dashoffset 260ms 90ms cubic-bezier(0.65, 0, 0.35, 1); }
    button:active:not(:disabled) .ring { transform: scale(0.88); }
    @keyframes nc-pop { 0% { transform: scale(0.8); } 55% { transform: scale(1.14); } 100% { transform: scale(1); } }
    @media (prefers-reduced-motion: reduce) {
      .ring, .tick, .is-done .tick { transition: none; }
      .is-done.pop .ring { animation: none; }
    }
  `,
  template: `
    <button
      type="button"
      role="checkbox"
      class="-m-2.5 size-11 shrink-0 inline-flex items-center justify-center rounded-full
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      [class.is-done]="done()"
      [class.pop]="touched()"
      [attr.aria-checked]="done()"
      [attr.aria-label]="label()"
      [attr.aria-busy]="busy() ? true : null"
      data-note-check
      (click)="onClick()"
    >
      <span
        class="ring size-6 rounded-full border-2 inline-flex items-center justify-center"
        [class.border-fg-subtle]="!done() && !paint()"
        [class.border-neutral-950/60]="!done() && paint()"
        [class.border-emerald-500]="done()"
        [class.bg-emerald-500]="done()"
      >
        <svg viewBox="0 0 16 16" class="size-3.5 text-white" fill="none" aria-hidden="true">
          <path class="tick" d="M3.5 8.5l3 3 6-7" stroke="currentColor" stroke-width="2.2"
                stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>
    </button>
  `,
})
export class NoteCheck {
  readonly done = input.required<boolean>();
  /** Nome acessível: "Marcar Trocar pneu como feita". */
  readonly label = input.required<string>();
  readonly busy = input(false);
  /** Em cima de um cartão pintado: o círculo vazio fica escuro (o cinza some no pastel). */
  readonly paint = input(false);
  readonly toggled = output<void>();

  /** Só anima o que o usuário marcou agora: a lista que abre com notas feitas não "pula". */
  protected readonly touched = signal(false);

  protected onClick(): void {
    this.touched.set(true);
    this.toggled.emit();
  }
}
