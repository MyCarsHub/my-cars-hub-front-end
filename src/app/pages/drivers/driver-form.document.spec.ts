import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CepService } from '../../services/cep.service';
import { DriverService } from '../../services/driver.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';

const CNPJ = '11222333000181';

/** O número do documento nunca perde o que a pessoa digitou: o tipo decide a regra, não o corte. */
describe.each(LOOKS)('DriverForm: número do documento ($look)', ({ next }) => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } },
        },
        { provide: DriverService, useValue: { create: vi.fn(() => EMPTY), listDocuments: () => of([]) } },
        { provide: CepService, useValue: { lookup: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const doc = (
      fixture.componentInstance as unknown as { form: DriverForm['form'] }
    ).form.controls.document;
    const field = () => el.querySelector<HTMLInputElement>('#motorista-doc-valor')!;
    const type = (value: string, caret = value.length, inputType = 'insertText') => {
      field().value = value;
      field().setSelectionRange(caret, caret);
      field().dispatchEvent(new InputEvent('input', { inputType }));
      fixture.detectChanges();
    };
    const pick = (kind: 'CPF' | 'CNPJ') => {
      doc.controls.type.setValue(kind);
      fixture.detectChanges();
    };
    return { doc, field, type, pick };
  }

  it('CNPJ colado com o tipo em CPF não é cortado: escolher CNPJ basta', () => {
    const { doc, field, type, pick } = setup();
    type('11.222.333/0001-81');
    expect(doc.controls.value.value).toBe(CNPJ);
    expect(doc.valid).toBe(false);
    // Tudo que está no valor está à vista.
    expect(field().value.replace(/\D/g, '')).toBe(CNPJ);
    pick('CNPJ');
    expect(doc.controls.value.value).toBe(CNPJ);
    expect(doc.valid).toBe(true);
  });

  it('CNPJ digitado número por número com o tipo em CPF chega inteiro', () => {
    const { doc, field, type } = setup();
    for (const digit of CNPJ) type(field().value + digit);
    expect(doc.controls.value.value).toBe(CNPJ);
  });

  it.each([11, 12, 13])('tipo CNPJ com %i números não vale', (size) => {
    const { doc, type, pick } = setup();
    pick('CNPJ');
    type(CNPJ.slice(0, size));
    expect(doc.valid).toBe(false);
    expect(doc.controls.value.errors).toEqual({ pattern: true });
  });

  it('trocar para CNPJ com um CPF inteiro no campo invalida', () => {
    const { doc, type, pick } = setup();
    type('52998224725');
    expect(doc.valid).toBe(true);
    pick('CNPJ');
    expect(doc.valid).toBe(false);
  });

  it('letra com o tipo em CPF fica à vista e não vale', () => {
    const { doc, field, type } = setup();
    type('12ABC345');
    expect(field().value.replace(/[^A-Z0-9]/g, '')).toBe('12ABC345');
    expect(doc.valid).toBe(false);
  });

  it.runIf(next)('apagar em cima do ponto apaga o número antes dele, na primeira vez', () => {
    const { doc, field, type } = setup();
    type('529982');
    expect(field().value).toBe('529.982');
    type('529982', 3, 'deleteContentBackward');
    expect(doc.controls.value.value).toBe('52982');
    expect(field().value).toBe('529.82');
    expect(field().selectionStart).toBe(2);
  });

  it.runIf(next)('corrigir no meio deixa o cursor onde estava', () => {
    const { field, type } = setup();
    type('529982247');
    type('5239.982.247', 3);
    expect(field().value).toBe('523.998.224-7');
    expect(field().selectionStart).toBe(3);
  });
});
