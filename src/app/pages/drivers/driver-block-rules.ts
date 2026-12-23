import { AbstractControl } from '@angular/forms';

import type { DriverResponse } from '../../types/driver.types';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { isValidCpf } from '../../utils/validators/cpf.validator';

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

/** `?abrir=` of the rental's "Completar" when the server said the stored CPF/CNPJ is invalid. */
export const DOCUMENT_BLOCK = 'documento';

/** How the API masks a stored CPF or CNPJ of the right length (back-end `PiiMask`). */
const MASKED_DOCUMENT = /^(?:\*{3}\.\*{3}\.\*{2}X|\*{2}\.\*{3}\.\*{3}\/\*{4})-\d{2}$/;

/**
 * The stored document as the edit form shows it, and whether it can be corrected. The back-end only
 * accepts a new document when the stored one is empty or invalid. The mask hides the digits, so a
 * wrong check digit cannot be seen here: only the rental knows it (`reason: INVALID`) and says so in
 * the link (`reportedInvalid`). A mask is never offered as text to edit: correcting starts empty.
 * `optional`: open only because of that link, so it may stay empty (nothing is sent, the stored stays).
 */
export function readStoredDocument(
  document: DriverResponse['document'],
  reportedInvalid: boolean,
): { value: string; fixable: boolean; optional: boolean } {
  const value = (document.value ?? '').trim().toUpperCase();
  const valid = document.type === 'CNPJ' ? isValidCnpj(value) : isValidCpf(value);
  const keepable = valid || MASKED_DOCUMENT.test(value);
  const fixable = reportedInvalid || !keepable;
  return { value: fixable && value.includes('*') ? '' : value, fixable, optional: fixable && keepable };
}
