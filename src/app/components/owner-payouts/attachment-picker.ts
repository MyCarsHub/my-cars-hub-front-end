import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { ATTACHMENT_ACCEPT, attachmentError } from '../../utils/reimbursements';
import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';
import { IconRow } from '../core/icon-row/icon-row';
import { MAX_DOCUMENT_LABEL } from '../documents/document-file-rules';

let nextId = 0;

/**
 * Foto ou PDF opcional (comprovante do Pix, extrato da tag). Mostra a miniatura da foto
 * escolhida ou o nome do PDF; "Trocar" e "Remover" aparecem depois da escolha. O arquivo
 * é validado como o back valida (formato e tamanho) antes de sair daqui.
 */
@Component({
  selector: 'app-attachment-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, IconRow],
  host: { class: 'block' },
  template: `
      <span [id]="labelId" class="sr-only">{{ label() }}</span>
      <input
        #pick
        type="file"
        class="sr-only"
        tabindex="-1"
        [id]="inputId"
        [accept]="accept"
        [attr.aria-labelledby]="labelId"
        [attr.aria-describedby]="hintId"
        (change)="onPick($event)"
        data-attachment-input
      />
      <app-icon-row
        icon="receipt"
        [title]="file()?.name ?? currentName() ?? label()"
        [detail]="file() ? kindLabel() + ', ' + sizeLabel() : hint()"
        [image]="preview()"
        [done]="!!file()"
        [attr.data-attachment-name]="file() ? '' : null"
      >
        <button type="button" appButton="neutral" small class="flex-none" data-attachment-pick [attr.aria-describedby]="labelId" (click)="pick.click()">
          {{ file() || current() ? 'Trocar' : 'Anexar' }}
        </button>
        @if (file(); as f) {
          <button
            type="button"
            (click)="clear(pick)"
            [attr.aria-label]="'Remover ' + f.name"
            class="press -mx-2 grid size-11 flex-none place-items-center rounded-full text-fg-muted hover:text-fg
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          ><app-icon name="close" [size]="20" /></button>
        }
      </app-icon-row>
      <p [id]="hintId" [class]="error() ? 'mt-1.5 text-sm text-danger-note' : 'sr-only'" [attr.role]="error() ? 'alert' : null">
        {{ error() ?? hint() }}
      </p>
  `,
})
export class AttachmentPicker {
  readonly label = input('Anexo (opcional)');
  readonly hint = input(`PDF, JPG, PNG, WebP ou HEIC, até ${MAX_DOCUMENT_LABEL}.`);
  /** Já existe um anexo gravado: o botão vira "Trocar". */
  readonly current = input(false);
  /** O nome do anexo gravado, no lugar do rótulo. */
  readonly currentName = input<string | null>(null);
  readonly picked = output<File | null>();

  protected readonly accept = ATTACHMENT_ACCEPT;
  protected readonly inputId = `attachment-${++nextId}`;
  protected readonly labelId = `${this.inputId}-label`;
  protected readonly hintId = `${this.inputId}-hint`;
  protected readonly file = signal<File | null>(null);
  protected readonly preview = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly kindLabel = computed(() => (this.file()?.type === 'application/pdf' ? 'PDF' : 'Foto'));
  protected readonly sizeLabel = computed(() => {
    const bytes = this.file()?.size ?? 0;
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  });

  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  protected onPick(event: Event): void {
    const target = event.target as HTMLInputElement;
    const f = target.files?.[0] ?? null;
    if (!f) return;
    const problem = attachmentError(f);
    if (problem) {
      this.error.set(problem);
      target.value = '';
      return;
    }
    this.error.set(null);
    this.revoke();
    this.file.set(f);
    this.preview.set(
      this.browser && f.type.startsWith('image/') && f.type !== 'image/heic' && f.type !== 'image/heif'
        ? URL.createObjectURL(f)
        : null,
    );
    this.picked.emit(f);
  }

  protected clear(picker: HTMLInputElement): void {
    picker.value = '';
    this.revoke();
    this.file.set(null);
    this.error.set(null);
    this.picked.emit(null);
  }

  private revoke(): void {
    const src = this.preview();
    if (src && this.browser) URL.revokeObjectURL(src);
    this.preview.set(null);
  }
}
