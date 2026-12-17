import { OwnerAddress } from '../types/owner.types';
import { normalizeCep } from './cep-mask';

/** Os sete campos do formulário, sempre texto. */
export type AddressFormValue = Record<keyof OwnerAddress, string>;

const KEYS: readonly (keyof OwnerAddress)[] = [
  'cep',
  'street',
  'number',
  'complement',
  'district',
  'city',
  'uf',
];

/** Endereço gravado -> valores do formulário (ausente vira vazio). */
export function toAddressFormValue(address: OwnerAddress | null | undefined): AddressFormValue {
  const out = {} as AddressFormValue;
  for (const key of KEYS) out[key] = (address?.[key] ?? '').trim();
  return out;
}

export function isBlankAddress(value: Partial<AddressFormValue>): boolean {
  return KEYS.every((key) => !(value[key] ?? '').trim());
}

/**
 * Formulário -> `address` do `OwnerRequest`, no contrato do backend:
 *  - `null` não grava nada no cadastro e MANTÉM o gravado na edição;
 *  - todos os campos em branco LIMPAM o gravado.
 *
 * Por isso o vazio depende do que já existia: na edição de quem tinha endereço, apagar tudo
 * manda o objeto em branco (limpa); em qualquer outro caso, vazio é `null` (nada a mudar).
 * Campo em branco num endereço preenchido vai `null`; o CEP vai só com os dígitos.
 */
export function toOwnerAddressPayload(
  value: AddressFormValue,
  storedAddress: OwnerAddress | null | undefined,
): OwnerAddress | null {
  if (isBlankAddress(value)) {
    const hadAddress = !!storedAddress && !isBlankAddress(toAddressFormValue(storedAddress));
    if (!hadAddress) return null;
    const cleared = {} as OwnerAddress;
    for (const key of KEYS) cleared[key] = '';
    return cleared;
  }
  const out = {} as OwnerAddress;
  for (const key of KEYS) {
    const v = value[key].trim();
    out[key] = v ? v : null;
  }
  out.cep = out.cep ? normalizeCep(out.cep) : null;
  out.uf = out.uf ? out.uf.toUpperCase() : null;
  return out;
}

/** Uma linha para leitura: "Rua das Flores, 123, apto 4 · Centro · São Paulo/SP". */
export function addressLine(address: OwnerAddress | null | undefined): string | null {
  if (!address) return null;
  const v = toAddressFormValue(address);
  const street = [v.street, v.number, v.complement].filter(Boolean).join(', ');
  const city = [v.city, v.uf].filter(Boolean).join('/');
  const line = [street, v.district, city].filter(Boolean).join(' · ');
  return line || null;
}
