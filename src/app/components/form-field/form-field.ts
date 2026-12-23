import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { EMPTY, switchMap } from 'rxjs';
import { resolveValidationMessage } from '../../services/validation-messages';
import { InfoTip } from '../info-tip/info-tip';

let nextFieldId = 0;

/**
 * Label + projected control + single inline error message.
 *
 * Owns the accessibility wiring for the field: it renders the `role="alert"` message
 * and exposes `fieldId` / `describedBy` / `invalid` for the companion
 * `appFieldControl` directive, which puts `aria-invalid` / `aria-describedby` on the
 * real `<input>` / `<select>` / `<textarea>`.
 *
 * Field-level errors are ALWAYS inline — never a toast.
 */
@Component({
  selector: 'app-form-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InfoTip],
  host: { class: 'block' },
  template: `
    @if (label()) {
      <label
        class="block text-sm font-medium text-fg-soft mb-1.5"
        [class]="tip() ? 'inline-block! align-top' : ''"
        [attr.for]="fieldId()"
      >
        {{ label() }}
        @if (required()) {
          <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
        }
      </label>
      @if (tip(); as text) {
        <app-info-tip #info class="ml-3 align-top!" [label]="'Explicar ' + label()" [controls]="tipId()" />
        <p class="mb-2 text-sm text-brand-blue-strong" [id]="tipId()" [hidden]="!info.expanded()">
          {{ text }}
        </p>
      }
    }

    <ng-content />

    @if (hint() && !errorMessage()) {
      <p class="text-xs text-fg-faint mt-1 next:text-sm next:text-fg-subtle" [id]="hintId()">{{ hint() }}</p>
    }
    @if (errorMessage(); as message) {
      <p class="text-xs text-rose-600 dark:text-rose-300 mt-1 next:text-sm" [id]="errorId()" role="alert">{{ message }}</p>
    }
  `,
})
export class FormField {
  /** Visible label. Leave empty to render the control without one. */
  readonly label = input('');
  /** The control this field represents. Drives the error message and ARIA state. */
  readonly control = input<AbstractControl | null>(null);
  /** O erro de quem valida sem reactive forms (as folhas de repasse); `null` = sem erro. */
  readonly error = input<string | null>(null);
  /** Explicit DOM id; auto-generated when omitted. */
  readonly controlId = input('');
  /** Persistent helper text, hidden while an error is showing. */
  readonly hint = input('');
  /** Renders the `*` marker and sets `aria-required` on the control. */
  readonly required = input(false);
  /** Explicação do campo atrás de um "i" ao lado do rótulo; abre no fluxo, acima do campo. */
  readonly tip = input('');
  /** Per-validator copy overrides, e.g. `{ pattern: 'Placa inválida.' }`. */
  readonly messages = input<Readonly<Record<string, string>>>({});
  /** `touched` (default) only shows after interaction; `always` shows immediately. */
  readonly showWhen = input<'touched' | 'always'>('touched');
  /**
   * Extra element ids to append to `aria-describedby`, space-separated.
   *
   * For content the consumer projects itself alongside the control — a lookup
   * warning, a live counter — which is neither the hint nor a validation error. The
   * hint/error slot is exclusive (one line at a time), so without this an extra
   * message would either be silently unassociated or would have to displace the hint.
   * Pass `''` (the default) to add nothing.
   */
  readonly describedByExtra = input('');

  private readonly autoId = `field-${++nextFieldId}`;

  /**
   * Reactive-forms controls are not signals, so mirror their event stream
   * (`AbstractControl.events`, Angular 18+) to re-evaluate the computeds below.
   */
  private readonly controlEvent = toSignal(
    toObservable(this.control).pipe(switchMap((control) => control?.events ?? EMPTY)),
  );

  readonly fieldId = computed(() => this.controlId() || this.autoId);
  readonly errorId = computed(() => `${this.fieldId()}-error`);
  readonly hintId = computed(() => `${this.fieldId()}-hint`);

  protected readonly tipId = computed(() => `${this.fieldId()}-tip`);

  readonly errorMessage = computed<string | null>(() => {
    this.controlEvent();
    const given = this.error();
    if (given) return given;
    const control = this.control();
    if (!control) return null;
    if (this.showWhen() === 'touched' && !control.touched && !control.dirty) return null;
    return resolveValidationMessage(control.errors, this.messages());
  });

  readonly invalid = computed(() => this.errorMessage() !== null);

  readonly describedBy = computed<string | null>(() => {
    const ids: string[] = [];
    if (this.invalid()) ids.push(this.errorId());
    else if (this.hint()) ids.push(this.hintId());

    const extra = this.describedByExtra().trim();
    if (extra) ids.push(extra);

    return ids.length > 0 ? ids.join(' ') : null;
  });
}

/**
 * Put this on the native control projected into `<app-form-field>`.
 * It owns `id`, `aria-invalid`, `aria-describedby`, `aria-required` and the border tint.
 *
 * The consuming template must NOT keep a static `border-edge`/`border-edge-field` class on the
 * control — this directive toggles it against `border-rose-400`.
 */
@Directive({
  selector: '[appFieldControl]',
  host: {
    // Visual novo: 48px, texto 16 e o raio do token em todo controle ligado a um campo.
    class: 'next:min-h-12 next:rounded-field next:text-base',
    '[attr.id]': 'field.fieldId()',
    '[attr.aria-invalid]': 'field.invalid() ? "true" : null',
    '[attr.aria-describedby]': 'field.describedBy()',
    // `aria-required` não é permitido no papel button (axe aria-allowed-attr): num gatilho de
    // folha o obrigatório fica no `*` visível e na mensagem de erro ligada por describedby.
    '[attr.aria-required]': 'field.required() && !isButton ? "true" : null',
    '[class.border-edge-field]': '!field.invalid()',
    '[class.border-rose-400]': 'field.invalid()',
  },
})
export class FieldControl {
  protected readonly field = inject(FormField);
  /** `tagName`, não `instanceof`: no SSR não existe `HTMLButtonElement` global. */
  protected readonly isButton =
    (inject(ElementRef).nativeElement as Element).tagName?.toUpperCase() === 'BUTTON';
}
