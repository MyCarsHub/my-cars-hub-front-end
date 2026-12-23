import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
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

/** Raw phone length (DDD + 9-digit mobile). A landline has one digit less. */
const PHONE_LENGTH = 11;
const COUNTRY = '55';

/** What only a phone is made of; a letter or a `*` means text or a masked number. */
const PHONE_CHARACTERS = /^[\d\s()+./-]*$/;
/** A whole mobile in our own mask: what the field holds when one key too many is pressed. */
const FULL_MASK = /^\(\d{2}\) \d{5}-\d{4}$/;

function digitsOf(value: string): string {
  return value.replace(/\D/g, '');
}

function fits(digits: string): boolean {
  return digits.length === PHONE_LENGTH || digits.length === PHONE_LENGTH - 1;
}

/** A mobile of the area code 55 (RS) in our own mask with digits to spare: that 55 is no country code. */
function isLongAreaCodeNumber(text: string): boolean {
  return /^\(55\) 9[\d-]+$/.test(text) && digitsOf(text).length > PHONE_LENGTH;
}

/**
 * The 10 or 11 digits of a Brazilian phone, or `null` when it is not one. The single place that
 * decides what 55 means: after a `+`, or in front of a number of its own (12 or 13 digits), it is
 * the country code and leaves; in a 10 or 11-digit number it is the area code (RS) and stays.
 */
export function nationalPhone(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();
  if (!PHONE_CHARACTERS.test(text) || isLongAreaCodeNumber(text)) return null;
  const digits = digitsOf(text);
  if (!text.startsWith('+') && fits(digits)) return digits;
  const rest = digits.startsWith(COUNTRY) ? digits.slice(COUNTRY.length) : '';
  return fits(rest) ? rest : null;
}

/**
 * What a phone means as a value: its 10 or 11 digits; an unfinished one, the digits so far;
 * anything that does not fit, the text itself, which no phone validator accepts. Never cut.
 */
export function phoneDigits(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  const digits = digitsOf(text);
  const unfinished = digits.length < PHONE_LENGTH && !text.startsWith('+') && PHONE_CHARACTERS.test(text);
  return nationalPhone(text) ?? (unfinished ? digits : text);
}

/** Empty is valid (pair with `Validators.required`); otherwise a whole Brazilian phone. */
export function phoneFormatValidator(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return !value || nationalPhone(value) ? null : { phoneFormat: true };
}

/**
 * `phoneFormatValidator` for what the person changes: the stored phone, still shown as it opened
 * (`formatPhoneDisplay`), is accepted whatever its shape, because `phoneToSave` sends it back as is.
 */
export function phoneUnlessStoredValidator(stored: () => string | null | undefined): ValidatorFn {
  return (control) =>
    control.value === formatPhoneDisplay(stored()) ? null : phoneFormatValidator(control);
}

/** Progressive layout of up to 11 digits; a whole landline has its own. */
function layout(digits: string): string {
  if (digits.length === PHONE_LENGTH - 1 && digits[2] !== '9') return landline(digits);
  if (digits.length > 6) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length > 2) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return digits ? `(${digits}` : '';
}

function landline(digits: string): string {
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
}

/**
 * Progressive `(00) 00000-0000` mask of what is being typed. Shared by the input handler and by
 * the forms that open with a draft. A number that does not fit stays whole, without a mask, so the
 * person sees it and the validator stops the save.
 *
 * `format` draws up to 11 digits, for a form with its own layout while typing.
 */
export function maskPhone(value: string | null | undefined, format: (digits: string) => string = layout): string {
  const text = (value ?? '').trim().replace(/[^\d\s()+./-]/g, '');
  const digits = nationalPhone(text) ?? digitsOf(text);
  // Kept as it came: bare digits starting with 55 would be read as a country code.
  if (isLongAreaCodeNumber(text)) return text;
  if (digits.length > PHONE_LENGTH) return digits;
  return text.startsWith('+') && !nationalPhone(text) ? `+${digits}` : format(digits);
}

/**
 * Drops the key that does not fit in a full mobile: `(55) 99999-9999` plus one digit is a slip,
 * and that 55 is the area code. A mobile starts with 9 after the area code, so
 * `(55) 11984-1233` is a country code still being typed and is left alone.
 */
function withoutExtraKey(text: string, digitsBeforeCaret: number): string {
  if (digitsOf(text).length !== PHONE_LENGTH + 1) return text;
  const end = digitsBeforeCaret > 0 ? caretAfterDigits(text, digitsBeforeCaret) : text.length;
  const full = layout(digitsOf(text.slice(0, end - 1) + text.slice(end)));
  const masked = text.startsWith('(') && text.length === full.length + 1 && FULL_MASK.test(full);
  const areaCode = !full.startsWith(`(${COUNTRY})`) || full[5] === '9';
  return masked && areaCode ? full : text;
}

/**
 * Display format of a stored phone, for reading and for opening a form: 11 digits
 * `(31) 98765-4321`, 10 digits `(31) 3300-0003`, both without the country code. Anything else
 * comes back trimmed as it was; empty is `''`.
 */
export function formatPhoneDisplay(value: string | null | undefined): string {
  const digits = nationalPhone(value);
  if (!digits) return (value ?? '').trim();
  return digits.length === PHONE_LENGTH ? layout(digits) : landline(digits);
}

/** One key, as opposed to a paste or an autofill, which bring a whole number at once. */
function isOneKey(event: Event): boolean {
  if (!(event instanceof InputEvent)) return false;
  return event.inputType === 'insertCompositionText' || (event.inputType === 'insertText' && (event.data ?? '').length < 2);
}

/**
 * What a phone field sends: the stored text itself while the field still shows it
 * (`formatPhoneDisplay`), so opening and saving never rewrites a number; else what was typed.
 */
export function phoneToSave(
  shown: string,
  stored: string | null | undefined,
  typed: (shown: string) => string = phoneDigits,
): string {
  return stored && shown === formatPhoneDisplay(stored) ? stored : typed(shown);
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
  format?: (digits: string) => string,
): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const typed = digitsOf(target.value.slice(0, target.selectionStart ?? target.value.length)).length;
  const oneKey = isOneKey(event);
  applyMaskedDocumentInput(event, control, (text) => maskPhone(oneKey ? withoutExtraKey(text, typed) : text, format));
}
