import { WritableSignal } from '@angular/core';
import { AbstractControl } from '@angular/forms';

import { CepService } from '../services/cep.service';
import { applyMaskedCepInput, normalizeCep } from './cep-mask';

/**
 * Endereço que o CEP preenche. Os quatro controles moram no MESMO grupo do `cep`
 * (`street`, `district`, `city`, `uf`), como nos formulários do motorista.
 */
type AddressGroup = AbstractControl;

/**
 * Busca o endereço do CEP e preenche rua, bairro, cidade e UF. O que o CEP não traz (CEP
 * geral de cidade pequena vem sem rua) fica como a pessoa deixou. Falha ou CEP inexistente:
 * nada muda, e o formulário segue salvável à mão (o `CepService` já engole o erro).
 */
export function fillAddressFromCep(
  cep: string,
  group: AddressGroup,
  service: CepService,
  loading: WritableSignal<boolean>,
  onFilled?: () => void,
): void {
  const digits = normalizeCep(cep);
  if (digits.length !== 8) return;
  loading.set(true);
  service.lookup(digits).subscribe({
    next: (res) => {
      loading.set(false);
      if (!res) return;
      const keep = (key: string): string => String(group.get(key)?.value ?? '');
      group.patchValue({
        street: res.street || keep('street'),
        district: res.district || keep('district'),
        city: res.city || keep('city'),
        uf: res.uf || keep('uf'),
      });
      onFilled?.();
    },
    error: () => loading.set(false),
  });
}

/**
 * Tecla no campo de CEP: máscara `00000-000` com o caret no lugar e, ao completar os 8
 * dígitos, a busca do endereço (sem esperar a pessoa sair do campo). Um handler só para
 * todo campo de CEP de endereço do motorista: cadastro, área do motorista e convite.
 */
export function onCepAutofillInput(
  event: Event,
  group: AddressGroup,
  service: CepService,
  loading: WritableSignal<boolean>,
  onFilled?: () => void,
): void {
  const control = group.get('cep');
  applyMaskedCepInput(event, control);
  fillAddressFromCep(String(control?.value ?? ''), group, service, loading, onFilled);
}
