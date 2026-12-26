import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';

import { clearServerErrors, parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { inviteErrorCopy } from '../../../services/invite-errors';
import { InvitesService } from '../../../services/invites.service';
import type { CreateInviteResponse } from '../../../types/invite.types';
import type { GivenAccess } from '../../../types/staff-access-options.types';
import { cpfShapeValidator, normalizeCpf } from '../../../utils/document-mask';
import { phoneDigits } from '../../../utils/phone-mask';
import { cpfValidator } from '../../../utils/validators/cpf.validator';
import { INVITE_REFUSED, InviteFailures, type InviteOpening } from './invite-failure';

/** Same pattern as the onboarding: DDD + number, masked or not. */
const PHONE_PATTERN = /^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$|^\d{10,11}$/;
const ALREADY_MEMBER = 'INVITE_ALREADY_MEMBER';

/** What to do with the answer. Neither `created` nor `failed` is called once the page is gone. */
export interface InviteAnswer {
  /** For a sheet that outlives its closing. Once it is over, a toast tells the failure. */
  opening?: InviteOpening;
  created(invite: CreateInviteResponse): void;
  /** The failure is in the form. */
  failed?(): void;
}

/**
 * The invite being written: name, e-mail, CPF, phone, and the `POST /invites`. Provided by the sheet
 * and not by the form, which comes and goes with the steps: what was typed is still there after Back
 * or after closing, and the answer of a send always reaches the sheet.
 */
@Injectable()
export class InvitePersonDraft {
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly failures = new InviteFailures();

  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  /** The e-mail the server says is already of someone with access to this company. */
  readonly alreadyMember = signal<string | null>(null);

  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(180)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    // The control holds MASKED TEXT, so both validators read text.
    cpf: ['', [Validators.required, cpfShapeValidator(), cpfValidator()]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });
  private readonly typed = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly name = computed(() => (this.typed().name ?? '').trim());
  readonly email = computed(() => (this.typed().email ?? '').trim());

  /** Drops what the server said of the last send. What was typed stays. */
  forgetRefusal(): void {
    clearServerErrors(this.form);
    this.error.set(null);
    this.alreadyMember.set(null);
  }

  /** Marks what is missing. `true` when it can be sent. */
  check(): boolean {
    this.forgetRefusal();
    // Mobile keyboards append a space after an address; trim BEFORE validating.
    const email = this.form.controls.email;
    const trimmed = email.value.trim();
    if (trimmed !== email.value) email.setValue(trimmed);
    if (this.form.invalid) this.form.markAllAsTouched();
    return this.form.valid;
  }

  /**
   * `access`: what a person of the team may do; `null` invites a manager. `ownWords`: a refusal is
   * shown as the server wrote it, which says which cause it was (the new invite).
   */
  send(access: GivenAccess | null, ownWords: boolean, answer: InviteAnswer): void {
    if (this.sending() || !this.check()) return;
    const raw = this.form.getRawValue();
    const written = JSON.stringify(raw);
    const always = { who: raw.name.trim(), current: () => true, replaced: () => false };
    const opening: InviteOpening = answer.opening ?? always;
    const watch = this.failures.watch(opening);
    this.sending.set(true);
    this.invites
      .create(
        {
          email: raw.email,
          role: access ? 'STAFF' : 'MANAGER',
          name: raw.name.trim(),
          cpf: normalizeCpf(raw.cpf),
          phone: phoneDigits(raw.phone),
          ...access,
        },
        ownedErrors(),
      )
      .subscribe({
        next: (invite) => {
          this.sending.set(false);
          // In a later opening the person may be writing the next invite over this one.
          const untouched = JSON.stringify(this.form.getRawValue()) === written;
          if (untouched || opening.current()) this.form.reset();
          if (!watch.sent()) answer.created(invite);
        },
        error: (err: HttpErrorResponse) => {
          this.sending.set(false);
          if (watch.failed(err)) return;
          this.error.set(this.failures.lost(err) ?? this.refusal(err, raw.email, ownWords));
          answer.failed?.();
        },
      });
  }

  /** Invite statuses with their own copy go to the banner; 400 field errors go inline. */
  private refusal(err: HttpErrorResponse, email: string, ownWords: boolean): string | null {
    if (parseApiError(err).code === ALREADY_MEMBER) this.alreadyMember.set(email);
    const specific = ownWords ? null : inviteErrorCopy(err, 'manage');
    if (specific) {
      this.apiErrors.claim(err);
      return specific;
    }
    return this.apiErrors.handleForm(err, this.form, INVITE_REFUSED).formMessage;
  }
}
