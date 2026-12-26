import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LOCKED_WHY, LockedFields } from './locked-fields';

describe('LockedFields', () => {
  it('reads the values as text, with one line saying who changes them, and no input', () => {
    const fixture = TestBed.createComponent(LockedFields);
    fixture.componentRef.setInput('rows', [
      { label: 'Valor', value: 'R$ 130,16' },
      { label: 'Vencimento', value: '10/01/2027' },
    ]);
    fixture.componentRef.setInput('why', LOCKED_WHY.expenses);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const said = (tag: string) => [...el.querySelectorAll(tag)].map((e) => e.textContent?.trim());
    expect(said('dt')).toEqual(['Valor', 'Vencimento']);
    expect(said('dd')).toEqual(['R$ 130,16', '10/01/2027']);
    expect(said('p')).toEqual(['Só quem pode mexer em gastos muda isto.']);
    expect(el.querySelectorAll('input, select, textarea, button')).toHaveLength(0);
  });
});
