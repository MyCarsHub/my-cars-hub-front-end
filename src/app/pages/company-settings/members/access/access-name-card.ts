import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from '@angular/core';

import { Icon } from '../../../../components/core/icon/icon';
import { AccessCount } from './access-count';
import { ACCESS_NAME_MAX, type AccessDraft } from './access-draft';
import { FOCUS, PAPER, PAPER_SOFT } from './access-look';

let nextId = 0;

/** The name of the access, how much it can do, and what is different from where it started. */
@Component({
  selector: 'app-access-name-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccessCount, Icon],
  host: { class: 'block' },
  template: `
    <section class="p-4" [class]="paper" aria-label="Nome do acesso e resumo">
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <label class="block text-sm" [class]="soft" [for]="id">
            Nome do acesso <span aria-hidden="true" class="text-rose-700">*</span>
          </label>
          <input
            #field
            type="text"
            autocomplete="off"
            placeholder="Ex.: Recepção"
            class="w-full bg-transparent py-1 text-lg placeholder:text-neutral-500 focus:outline-none"
            [id]="id"
            [value]="draft().name()"
            [attr.maxlength]="max"
            aria-required="true"
            [attr.aria-invalid]="draft().nameMissing() ? 'true' : null"
            [attr.aria-describedby]="draft().nameMissing() ? id + '-error' : null"
            (input)="draft().rename(field.value)"
          />
        </div>
        <button
          type="button"
          class="press grid size-11 shrink-0 place-items-center rounded-full bg-black/5"
          [class]="draft().nameMissing() ? focus + ' text-rose-700' : focus"
          aria-label="Mudar o nome do acesso"
          (click)="focusName()"
        >
          <app-icon name="edit" [size]="20" />
        </button>
      </div>
      @if (draft().nameMissing()) {
        <p role="alert" class="text-sm text-rose-700" [id]="id + '-error'">
          Dê um nome a este acesso.
        </p>
      }
      <app-access-count class="mt-2" [count]="draft().count()" />
      @if (draft().changes().length > 0) {
        <div class="mt-3 flex items-center justify-between gap-3">
          <p class="text-sm" [class]="soft" role="status">{{ draft().changesLabel() }}</p>
          <button
            type="button"
            data-access-undo
            class="press min-h-11 rounded-full bg-black/5 px-4 text-sm font-semibold"
            [class]="focus"
            (click)="draft().undo()"
          >
            Desfazer
          </button>
        </div>
      }
    </section>
  `,
})
export class AccessNameCard {
  readonly draft = input.required<AccessDraft>();

  protected readonly id = `access-name-${++nextId}`;
  protected readonly max = ACCESS_NAME_MAX;
  protected readonly paper = PAPER;
  protected readonly soft = PAPER_SOFT;
  protected readonly focus = FOCUS;
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  focusName(): void {
    this.field().nativeElement.focus();
  }
}
