import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { NOTE_KIND_LABEL, NoteKind } from '../../types/note.types';
import { INK, NOTE_DOT, NOTE_PAINT } from './note-paint';

const KINDS: readonly NoteKind[] = ['TASK', 'NOTE', 'COMPLAINT'];

/**
 * Tipo da anotação na folha de criar/editar (canvas AnotFolha): três botões que ficam pintados
 * na cor do tipo quando escolhidos, como o cartão que a nota vai virar. Rádios nativos por baixo:
 * setas, Tab e leitor de tela já funcionam sem código.
 */
@Component({
  selector: 'app-note-kind-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="grid grid-cols-3 gap-2" data-note-kind-picker>
      <legend class="sr-only">Tipo</legend>
      @for (k of kinds; track k) {
        <label class="pick relative cursor-pointer">
          <input
            type="radio"
            class="peer sr-only"
            name="note-kind"
            [value]="k"
            [checked]="k === value()"
            [attr.data-kind]="k"
            (change)="valueChange.emit(k)"
          />
          <span
            class="flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold
                   peer-focus-visible:ring-2 peer-focus-visible:ring-primary-400 peer-focus-visible:ring-offset-2"
            [class]="k === value() ? paint[k] : 'bg-surface-sunken text-fg-soft'"
          >
            @if (k !== value()) {
              <i class="size-1.5 rounded-full" [class]="square[k]" aria-hidden="true"></i>
            }
            {{ label[k] }}
          </span>
        </label>
      }
    </fieldset>
  `,
  styles: `
    .pick span { transition: background-color 200ms ease, color 200ms ease, transform 160ms cubic-bezier(0.32, 0.72, 0, 1); }
    .pick:active span { transform: scale(0.97); }
    @media (prefers-reduced-motion: reduce) { .pick span { transition: none; } .pick:active span { transform: none; } }
  `,
})
export class NoteKindPicker {
  readonly value = input.required<NoteKind>();
  readonly valueChange = output<NoteKind>();

  protected readonly kinds = KINDS;
  protected readonly label = NOTE_KIND_LABEL;
  protected readonly paint: Record<NoteKind, string> = {
    TASK: `${NOTE_PAINT.TASK} ${INK}`,
    NOTE: `${NOTE_PAINT.NOTE} ${INK}`,
    COMPLAINT: `${NOTE_PAINT.COMPLAINT} ${INK}`,
  };
  protected readonly square = NOTE_DOT;
}
