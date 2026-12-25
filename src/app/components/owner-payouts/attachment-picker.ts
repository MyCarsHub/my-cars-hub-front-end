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

import { UiNext } from '../../services/ui-next.service';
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
    @if (next()) {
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
    } @else {
    <div class="flex flex-col gap-1.5">
      <span [id]="labelId" class="text-sm font-medium text-fg-soft">{{ label() }}</span>
      <input
        #picker
        type="file"
        class="sr-only"
        [id]="inputId"
        [accept]="accept"
        [attr.aria-labelledby]="labelId"
        [attr.aria-describedby]="hintId"
        (change)="onPick($event)"
        data-attachment-input
      />
      @if (file(); as f) {
        <div class="flex items-center gap-3 rounded-2xl bg-surface-sunken dark:bg-canvas p-2.5 pr-3 enter-up">
          @if (preview(); as src) {
            <img
              [src]="src"
              alt=""
              class="size-14 shrink-0 rounded-xl object-cover outline outline-1 -outline-offset-1 outline-fg/10"
            />
          } @else {
            <span
              aria-hidden="true"
              class="size-14 shrink-0 rounded-xl bg-surface grid place-items-center text-xs font-bold tracking-wide text-fg-muted"
            >PDF</span>
          }
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-fg" data-attachment-name>{{ f.name }}</span>
            <span class="block text-xs text-fg-subtle tabular-nums">{{ sizeLabel() }}</span>
          </span>
          <button
            type="button"
            (click)="picker.click()"
            class="press min-h-11 px-3 rounded-xl text-sm font-semibold text-fg-soft hover:bg-surface
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >Trocar</button>
          <button
            type="button"
            (click)="clear(picker)"
            [attr.aria-label]="'Remover ' + f.name"
            class="press size-11 grid place-items-center rounded-full text-fg-subtle hover:bg-surface hover:text-fg
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >
            <svg viewBox="0 0 20 20" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      } @else {
        <button
          type="button"
          (click)="picker.click()"
          data-attachment-pick
          class="press w-full min-h-14 rounded-2xl border border-dashed border-edge-strong px-4
                 inline-flex items-center justify-center gap-2 text-sm font-semibold text-fg-soft
                 hover:bg-surface-muted transition-colors duration-150
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          {{ current() ? 'Trocar o anexo' : 'Anexar foto ou PDF' }}
        </button>
      }
      <p [id]="hintId" class="text-xs" [class]="error() ? 'text-red-700 dark:text-red-300' : 'text-fg-subtle'" [attr.role]="error() ? 'alert' : null">
        {{ error() ?? hint() }}
      </p>
    </div>
    }
  `,
})
export class AttachmentPicker {
  protected readonly next = inject(UiNext).on;
  readonly label = input('Anexo (opcional)');
  readonly hint = input(`PDF, JPG, PNG, WebP ou HEIC, até ${MAX_DOCUMENT_LABEL}.`);
  /** Já existe um anexo gravado: o botão vira "Trocar o anexo". */
  readonly current = input(false);
  /** O nome do anexo gravado, no lugar do rótulo (visual novo). */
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
