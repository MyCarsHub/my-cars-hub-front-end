import { AbstractControl } from '@angular/forms';

/** Blocks that are optional at registration but must be empty or complete (see `requiredUnlessOptional`). */
export const ADDRESS_KEYS = ['cep', 'street', 'district', 'city', 'uf'] as const;
export const LICENSE_KEYS = ['licenseNumber', 'licenseCategory', 'licenseExpiry'] as const;
/** Every address field, the optional ones included: what "the user changed the address" compares. */
export const ADDRESS_ALL_KEYS = ['cep', 'street', 'number', 'complement', 'district', 'city', 'uf'] as const;

/**
 * A block is "started" once any of its fields has a non-blank value. Single source for both the
 * validator (`requiredUnlessOptional`) and the required marks (`addressRequired` /
 * `licenseRequired`), so what the screen marks and what the form demands cannot drift apart.
 */
export function blockStarted(parent: AbstractControl | null, keys: readonly string[]): boolean {
  if (!parent) return false;
  return keys.some((key) => String(parent.get(key)?.value ?? '').trim() !== '');
}
