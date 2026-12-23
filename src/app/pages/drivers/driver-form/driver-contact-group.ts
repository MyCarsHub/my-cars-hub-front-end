import { FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { merge, take } from 'rxjs';

import { ContactRelationship, ThirdPartyContact } from '../../../types/driver.types';

/** Bloco repetível de contato de terceiro (FEAT-0067) — máx. 3, ver types. */
export type ThirdPartyContactGroup = FormGroup<{
  fullName: FormControl<string>;
  phone: FormControl<string>;
  relationship: FormControl<ContactRelationship | ''>;
}>;

/**
 * Os `validators` não cobram o valor gravado no servidor: só o que o usuário mudou nesta tela.
 * Sem valor gravado (contato novo), valem sempre.
 */
function unlessStored(stored: string | null | undefined, validators: ValidatorFn[]): ValidatorFn {
  const check = Validators.compose(validators) ?? (() => null);
  return (control) =>
    stored !== null && stored !== undefined && control.value === stored ? null : check(control);
}

function control<T>(value: T, validators: ValidatorFn[]): FormControl<T> {
  return new FormControl(value, { nonNullable: true, validators });
}

/**
 * Contato gravado entra EXATAMENTE como veio do servidor (nome e telefone sem corte nem
 * reformatação — um telefone com DDI tem mais de 11 dígitos) e só é validado depois que o
 * usuário mexe nele: um valor antigo fora da regra de hoje não trava o salvar de outra coisa.
 */
export function contactGroup(existing?: ThirdPartyContact): ThirdPartyContactGroup {
  // Contato gravado antes do parentesco existir chega com `relationship` nulo. Intocado, ele
  // volta como veio (o servidor aceita ausente); exigir o campo já na carga travaria o salvar
  // de QUALQUER alteração do motorista. Passa a ser obrigatório quando o contato é editado.
  const legacy = existing !== undefined && !existing.relationship;
  const group: ThirdPartyContactGroup = new FormGroup({
    fullName: control(existing?.fullName ?? '', [
      unlessStored(existing?.fullName, [Validators.required, Validators.maxLength(180)]),
    ]),
    // Validação idêntica ao telefone principal do form.
    phone: control(existing?.phone ?? '', [
      unlessStored(existing?.phone, [Validators.required, Validators.pattern(/^\d{10,11}$/)]),
    ]),
    // Obrigatório para contato novo ou editado (decisão do dono, 16/11); o servidor aceita
    // ausente só por compatibilidade com cliente antigo.
    relationship: control<ContactRelationship | ''>(
      existing?.relationship ?? '',
      legacy ? [] : [Validators.required],
    ),
  });
  if (legacy) {
    // Self-completing: dispara uma vez e morre junto com o grupo.
    merge(group.controls.fullName.valueChanges, group.controls.phone.valueChanges)
      .pipe(take(1))
      .subscribe(() => {
        group.controls.relationship.setValidators([Validators.required]);
        group.controls.relationship.updateValueAndValidity();
      });
  }
  return group;
}

/** `(11) 98765-4321` ou `(11) 3456-7890`, conforme a pessoa digita. */
export function formatPhone(digits: string): string {
  const d = digits.slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
}

/** Máscara quando os dígitos cabem nela (10 ou 11); senão o texto como está, sem cortar nada. */
export function contactPhoneDisplay(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.length === 10 || digits.length === 11 ? formatPhone(digits) : value;
}

/** Bloqueia o que não é número ANTES de entrar no campo; colar passa e o `(input)` limpa. */
export function onlyDigits(event: InputEvent): void {
  if (event.inputType === 'insertText' && event.data && !/^\d+$/.test(event.data)) {
    event.preventDefault();
  }
}
