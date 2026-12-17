import { describe, expect, it } from 'vitest';

import { addressLine, toAddressFormValue, toOwnerAddressPayload } from './owner-address';

const blank = toAddressFormValue(null);

describe('owner-address', () => {
  it('toAddressFormValue: ausente vira texto vazio', () => {
    expect(blank).toEqual({ cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' });
  });

  it('vazio sem endereço gravado é null (cadastro sem endereço / edição mantém)', () => {
    expect(toOwnerAddressPayload(blank, null)).toBeNull();
    expect(toOwnerAddressPayload(blank, undefined)).toBeNull();
  });

  it('vazio com endereço gravado é o objeto em branco (limpa)', () => {
    const stored = { ...blank, city: 'Itapevi', uf: 'SP' };
    expect(toOwnerAddressPayload(blank, stored)).toEqual(blank);
  });

  it('preenchido: aparado, CEP só dígitos, UF maiúscula, vazio vira null', () => {
    const payload = toOwnerAddressPayload(
      { ...blank, cep: ' 06654-000 ', street: ' Rua A ', uf: 'sp' },
      null,
    );
    expect(payload).toEqual({
      cep: '06654000', street: 'Rua A', number: null, complement: null, district: null, city: null, uf: 'SP',
    });
  });

  it('addressLine resume para o detalhe', () => {
    expect(
      addressLine({ cep: null, street: 'Rua A', number: '12', complement: null, district: 'Centro', city: 'Itapevi', uf: 'SP' }),
    ).toBe('Rua A, 12 · Centro · Itapevi/SP');
    expect(addressLine(null)).toBeNull();
  });
});
