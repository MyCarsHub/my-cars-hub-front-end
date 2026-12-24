import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * O aviso com "Desfazer" do canvas AnotConcluir: cartão escuro no rodapé (acima do "+" no
 * celular), texto à esquerda e "Desfazer" laranja com alvo de 44px. Quem decide quanto tempo
 * ele fica é a tela. No visual novo é a pílula das pranchas Luxo, a mesma do `app-toast-host`.
 */
@Component({
  selector: 'app-note-undo-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: `pointer-events-none fixed inset-x-0 z-[110] flex justify-center px-4
            bottom-[calc(5.5rem+env(safe-area-inset-bottom)+var(--consent-banner-h,0px))] lg:bottom-6`,
  },
  styles: `
    .toast { animation: toast-in 220ms cubic-bezier(0.32, 0.72, 0, 1) both; }
    @keyframes toast-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .toast { animation: none; } }
  `,
  template: `
    <div class="toast pointer-events-auto flex h-14 w-full max-w-sm items-center justify-between gap-2 rounded-2xl bg-surface pl-4 pr-2
                text-sm text-fg shadow-[0_12px_30px_rgb(0_0_0/0.45)]
                next:h-15 next:rounded-[1.875rem] next:bg-black next:pl-5 next:pr-1.5 next:text-base next:font-medium next:text-white
                next:shadow-[0_14px_50px_rgb(0_0_0/0.6)] next:dark:bg-white next:dark:text-black"
         role="status" data-note-undo-toast data-popup-panel>
      <span class="min-w-0 truncate">{{ message() }}</span>
      <button type="button" data-note-undo
              class="press min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-primary-700 dark:text-primary-400
                     next:min-h-12 next:rounded-3xl next:bg-white next:px-5 next:text-base next:font-medium next:text-black
                     next:dark:bg-black next:dark:text-white
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              (click)="undo.emit()">Desfazer</button>
    </div>
  `,
})
export class NoteUndoToast {
  readonly message = input.required<string>();
  readonly undo = output<void>();
}
