import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AddressFields } from './address-fields';

const FIELDS = ['street', 'number', 'complement', 'district', 'city'] as const;

function limitsWith(limits?: Record<string, number>): number[] {
  const text = { cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' };
  const fixture = TestBed.createComponent(AddressFields);
  fixture.componentRef.setInput('group', TestBed.inject(FormBuilder).nonNullable.group(text));
  if (limits) fixture.componentRef.setInput('limits', limits);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return FIELDS.map((name) => root.querySelector<HTMLInputElement>(`[data-address-${name}]`)!.maxLength);
}

describe('AddressFields: tamanho dos campos', () => {
  it('quem não pede nada continua com os tamanhos de sempre', () => {
    expect(limitsWith()).toEqual([200, 20, 100, 100, 120]);
  });

  it('quem monta diz até onde o servidor aceita, só nos campos que quiser', () => {
    expect(limitsWith({ complement: 120, district: 120 })).toEqual([200, 20, 120, 120, 120]);
  });
});
