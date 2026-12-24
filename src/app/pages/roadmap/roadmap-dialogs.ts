import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../components/core/button/button';
import { FieldControl, FormField } from '../../components/form-field/form-field';

/** "Nova sugestão" e "Editar sugestão". O formulário e o envio são da página. */
@Component({
  selector: 'app-roadmap-task-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    AlertBanner,
    BottomSheet,
    Button,
    FormField,
    FieldControl,
  ],
  template: `
    <ng-template #fields>
      <div class="space-y-4" [formGroup]="form()">
        <app-form-field
          label="Título"
          controlId="task-title"
          [required]="true"
          [control]="form().controls.title"
          [messages]="titleMessages()"
        >
          <input
            appFieldControl
            type="text"
            formControlName="title"
            (keydown.enter)="onTitleEnter($event)"
            maxlength="120"
            placeholder="Ex: Notificações por WhatsApp"
            class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base sm:text-sm text-fg-body focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors"
          />
        </app-form-field>

        <app-form-field
          label="Descrição"
          controlId="task-description"
          [control]="form().controls.description"
          [messages]="descriptionMessages()"
        >
          <textarea
            appFieldControl
            formControlName="description"
            [attr.maxlength]="descriptionMaxLength()"
            rows="5"
            placeholder="Detalhe o problema e como sua ideia melhora o produto."
            class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base sm:text-sm text-fg-body focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors resize-none"
          ></textarea>
          <p class="text-xs text-fg-faint tabular-nums text-right mt-1">
            {{ descriptionLength() }} / {{ descriptionMaxLength() }}
          </p>
        </app-form-field>

        @if (error(); as dialogError) {
          <app-alert-banner variant="error" [message]="dialogError" />
        }
      </div>
    </ng-template>

    @if (next()) {
      <app-bottom-sheet
        [title]="heading()"
        subtitle="Descreva sua ideia com clareza. Boas descrições recebem mais combustível."
        [busy]="submitting()"
        (closed)="closed.emit()"
      >
        <ng-container [ngTemplateOutlet]="fields" />
        <div sheetFooter class="flex items-center justify-between gap-2 pt-2">
          <button type="button" appButton="neutral" [disabled]="submitting()" (click)="cancel()">
            Cancelar
          </button>
          <button
            type="button"
            appButton
            class="grow"
            data-task-submit
            [disabled]="submitting() || form().invalid"
            (click)="submitted.emit()"
          >
            {{ submitLabel() }}
          </button>
        </div>
      </app-bottom-sheet>
    } @else {
      <!-- prettier-ignore -->
      <div class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" (click)="closed.emit()" aria-hidden="true"></div> <!-- gate-ok: fe-handmade-overlay moved from roadmap.html, today's look -->
      <!-- prettier-ignore -->
      <div role="dialog" aria-modal="true" aria-labelledby="task-dialog-title" class="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"> <!-- gate-ok: fe-handmade-overlay moved from roadmap.html, today's look -->
        <div
          class="bg-surface rounded-2xl shadow-2xl border border-edge-soft w-full max-w-lg pointer-events-auto overflow-hidden"
        >
          <form [formGroup]="form()" (ngSubmit)="submitted.emit()">
            <div class="p-6">
              <h2 id="task-dialog-title" class="text-base font-semibold text-fg mb-1">
                {{ heading() }}
              </h2>
              <p class="text-sm text-fg-subtle mb-5">
                Descreva sua ideia com clareza. Boas descrições recebem mais combustível.
              </p>
              <ng-container [ngTemplateOutlet]="fields" />
            </div>
            <div
              class="flex items-center justify-end gap-3 px-6 py-4 bg-surface-muted border-t border-edge-soft"
            >
              <button
                type="button"
                (click)="closed.emit()"
                [disabled]="submitting()"
                class="px-4 py-2 text-sm font-medium text-fg-muted bg-surface border border-edge hover:bg-surface-sunken rounded-xl transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                [disabled]="submitting() || form().invalid"
                class="px-4 py-2 text-sm font-semibold bg-primary-700 text-white hover:bg-primary-800 rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {{ submitLabel() }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class RoadmapTaskDialog {
  readonly next = input(false);
  readonly form = input.required<
    FormGroup<{ title: FormControl<string>; description: FormControl<string> }>
  >();
  readonly heading = input.required<string>();
  readonly submitLabel = input.required<string>();
  readonly submitting = input(false);
  readonly error = input<string | null>(null);
  readonly descriptionLength = input(0);
  readonly descriptionMaxLength = input.required<number>();
  readonly titleMessages = input.required<Readonly<Record<string, string>>>();
  readonly descriptionMessages = input.required<Readonly<Record<string, string>>>();
  readonly submitted = output<void>();
  readonly closed = output<void>();

  private readonly sheet = viewChild(BottomSheet);

  /** A folha nova não tem `<form>`; no visual de hoje o `ngSubmit` já cuida do Enter. */
  protected onTitleEnter(event: Event): void {
    if (!this.next() || (event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    if (!this.submitting() && this.form().valid) this.submitted.emit();
  }

  protected cancel(): void {
    this.sheet()?.requestClose();
  }
}

/** Motivo da rejeição (só o admin da plataforma chega aqui). */
@Component({
  selector: 'app-roadmap-reject-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, BottomSheet, Button],
  template: `
    <ng-template #field>
      <textarea
        [value]="note()"
        (input)="onInput($event)"
        maxlength="500"
        rows="4"
        aria-label="Motivo da rejeição"
        placeholder="Motivo da rejeição..."
        class="w-full bg-surface-muted border border-edge-field rounded-xl px-4 py-3 text-base sm:text-sm text-fg-body focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors resize-none"
      ></textarea>
    </ng-template>

    @if (next()) {
      <app-bottom-sheet
        title="Rejeitar sugestão"
        subtitle="Explique brevemente por que a sugestão foi rejeitada (opcional)."
        (closed)="cancelled.emit()"
      >
        <ng-container [ngTemplateOutlet]="field" />
        <div sheetFooter class="flex items-center justify-between gap-2 pt-2">
          <button type="button" appButton="neutral" (click)="cancel()">Cancelar</button>
          <button type="button" appButton class="grow" (click)="confirmed.emit()">Rejeitar</button>
        </div>
      </app-bottom-sheet>
    } @else {
      <!-- prettier-ignore -->
      <div class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" (click)="cancelled.emit()" aria-hidden="true"></div> <!-- gate-ok: fe-handmade-overlay moved from roadmap.html, today's look -->
      <!-- prettier-ignore -->
      <div role="dialog" aria-modal="true" aria-labelledby="reject-dialog-title" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 pointer-events-none"> <!-- gate-ok: fe-handmade-overlay moved from roadmap.html, today's look -->
        <div
          class="bg-surface rounded-t-2xl sm:rounded-2xl shadow-2xl border border-edge-soft w-full max-w-md pointer-events-auto overflow-hidden"
        >
          <div class="p-5 sm:p-6">
            <h2 id="reject-dialog-title" class="text-base font-semibold text-fg mb-1">
              Rejeitar sugestão
            </h2>
            <p class="text-sm text-fg-subtle mb-4 sm:mb-5">
              Explique brevemente por que a sugestão foi rejeitada (opcional).
            </p>
            <ng-container [ngTemplateOutlet]="field" />
          </div>
          <div
            class="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 px-5 sm:px-6 py-4 bg-surface-muted border-t border-edge-soft"
          >
            <button
              type="button"
              (click)="cancelled.emit()"
              class="w-full sm:w-auto px-4 py-2.5 text-sm font-medium text-fg-muted bg-surface border border-edge hover:bg-surface-sunken rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              (click)="confirmed.emit()"
              class="w-full sm:w-auto px-4 py-2.5 text-sm font-semibold bg-rose-500 text-white hover:bg-rose-600 rounded-xl transition-colors shadow-sm"
            >
              Rejeitar
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class RoadmapRejectDialog {
  readonly next = input(false);
  readonly note = input('');
  readonly noteChange = output<string>();
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  private readonly sheet = viewChild(BottomSheet);

  protected onInput(event: Event): void {
    this.noteChange.emit((event.target as HTMLTextAreaElement).value);
  }

  protected cancel(): void {
    this.sheet()?.requestClose();
  }
}
