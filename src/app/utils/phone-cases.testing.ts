/**
 * The phone table every form's spec runs: what reaches the field, what it shows and the digits it
 * means. 55 is the country code and also an area code (RS), so both live here side by side.
 */
export const PHONES: readonly (readonly [typed: string, shown: string, digits: string])[] = [
  ['5511984123378', '(11) 98412-3378', '11984123378'],
  ['+55 11 98412-3378', '(11) 98412-3378', '11984123378'],
  ['551132654321', '(11) 3265-4321', '1132654321'],
  ['11984123378', '(11) 98412-3378', '11984123378'],
  ['(55) 99999-9999', '(55) 99999-9999', '55999999999'],
  // One key too many on a full RS number: the key is ignored, never the 55.
  ['(55) 99999-99991', '(55) 99999-9999', '55999999999'],
];

/** Neither 10 nor 11 digits, or another country: shown whole, never saved. */
export const UNFIT_PHONES: readonly string[] = ['+1 415 555 0100', '119841233771', '1198412'];

/** A paste is cut by the browser at `maxlength`: `+55 (11) 98412-3378` needs 19. */
export const PASTED_LENGTH = 19;

export function acceptsPaste(input: HTMLInputElement): boolean {
  return input.maxLength < 0 || input.maxLength >= PASTED_LENGTH;
}

/** Types over a field at once, as a paste or an autofill does. */
export function putPhone(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** One key at a time at the end, as a person does. */
export function typePhone(input: HTMLInputElement, keys: string, settle: () => void = () => undefined): void {
  for (const key of keys) {
    input.value += key;
    input.setSelectionRange(input.value.length, input.value.length);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: key }));
    settle();
  }
}
