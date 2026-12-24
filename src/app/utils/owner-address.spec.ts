import { describe, expect, it } from 'vitest';

import { addressLine, toAddressFormValue } from './owner-address';

const blank = toAddressFormValue(null);

describe('owner-address', () => {
  it('toAddressFormValue: ausente vira texto vazio', () => {
    expect(blank).toEqual({ cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' });
  });

  it('addressLine resume para o detalhe', () => {
    expect(
      addressLine({ cep: null, street: 'Rua A', number: '12', complement: null, district: 'Centro', city: 'Itapevi', uf: 'SP' }),
    ).toBe('Rua A, 12 · Centro · Itapevi/SP');
    expect(addressLine(null)).toBeNull();
  });
});
