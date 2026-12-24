import { OwnerAddress } from '../types/owner.types';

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

/** Uma linha para leitura: "Rua das Flores, 123, apto 4 · Centro · São Paulo/SP". */
export function addressLine(address: OwnerAddress | null | undefined): string | null {
  if (!address) return null;
  const v = toAddressFormValue(address);
  const street = [v.street, v.number, v.complement].filter(Boolean).join(', ');
  const city = [v.city, v.uf].filter(Boolean).join('/');
  const line = [street, v.district, city].filter(Boolean).join(' · ');
  return line || null;
}
