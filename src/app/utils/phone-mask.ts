import { AbstractControl } from '@angular/forms';
import { applyMaskedDocumentInput } from './document-mask';

/**
 * Brazilian phone helpers, shaped like `document-mask.ts` and sharing its caret-aware
 * input handler.
 *
 * **A phone is ALWAYS a string.** Nothing here converts one to a number: a DDD like
 * `011` would lose its leading zero the moment it became `Number('011...')`. Values stay
 * strings from the keystroke to the request body — the caller strips separators before
 * POST'ing (see `utils/format.ts:stripDigits`).
 *
 * Shape only — there are no check digits to verify on a phone number.
 */

/** Raw phone length (DDD + 9-digit mobile). */
const PHONE_LENGTH = 11;

/** Digits-only, capped at the phone length. Leading zeros survive — it stays a string. */
export function normalizePhone(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\D/g, '').slice(0, PHONE_LENGTH);
}

/**
 * Progressive `(00) 00000-0000` mask. Shared by the input handler and by hydration
 * `patchValue`, so a value coming back from the backend (raw digits) renders exactly
 * like one the user typed.
 */
export function maskPhone(value: string | null | undefined): string {
  const digits = normalizePhone(value);
  if (digits.length > 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length > 2) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length > 0) return `(${digits}`;
  return digits;
}

/**
 * Display (not typing) format of a stored phone: 11 digits `(31) 98765-4321`, 10 digits — a
 * landline — `(31) 3300-0003`. `maskPhone` is progressive and would cut a landline as
 * `(31) 33000-003`. Anything else comes back trimmed as it was; empty is `''`.
 */
export function formatPhoneDisplay(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length === PHONE_LENGTH) return maskPhone(digits);
  if (digits.length === PHONE_LENGTH - 1) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return (value ?? '').trim();
}

/**
 * Digits of a stored Brazilian phone without the country code, never cut: `+55 11 98765-4321` and
 * `5511987654321` give `11987654321`. Twelve digits without the `+` stay as they are: they may be
 * DDD 55 plus a slip.
 */
export function withoutCountryCode(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  const withCountry = (value ?? '').trim().startsWith('+') || digits.length === PHONE_LENGTH + 2;
  return withCountry && digits.startsWith('55') ? digits.slice(2) : digits;
}

/** `withoutCountryCode` capped at the phone length: what a phone field accepts while typing. */
export function nationalPhone(value: string | null | undefined): string {
  return normalizePhone(withoutCountryCode(value));
}

/**
 * What a phone field sends: the stored text itself while the field still shows it
 * (`formatPhoneDisplay`), so opening and saving never rewrites a number; else the typed digits.
 */
export function phoneToSave(shown: string, stored: string | null | undefined): string {
  return stored && shown === formatPhoneDisplay(stored) ? stored : nationalPhone(shown);
}

/**
 * Index in `masked` right after its `count`-th digit.
 *
 * Counting DIGITS instead of raw characters is what makes the caret survive a re-format:
 * the masked string grows and shrinks as separators appear and disappear, so the raw
 * index the browser reports before the mask runs no longer means the same place after it.
 */
export function caretAfterDigits(masked: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < masked.length; i++) {
    if (/\d/.test(masked[i])) {
      seen++;
      if (seen === count) return i + 1;
    }
  }
  return masked.length;
}

/**
 * Re-formats a masked phone field on every keystroke and puts the caret back where the
 * user was typing — re-writing the control value would otherwise park it at the end of
 * the string, which makes mid-string edits unusable on a phone (the platform's main use).
 *
 * Delegates to the document handler, which is mask-agnostic: it only ever counts
 * alphanumerics, and in a phone every alphanumeric is a digit. That also inherits the
 * backspace-onto-a-separator handling, so the key never looks dead.
 */
export function applyMaskedPhoneInput(
  event: Event,
  control: AbstractControl | null | undefined,
): void {
  applyMaskedDocumentInput(event, control, maskPhone);
}
