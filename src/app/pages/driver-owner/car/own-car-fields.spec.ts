import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { OwnCarFields } from './own-car-fields';
import { CAR_FIELDS, DOCUMENT_FIELDS, missingFields, ownCarForm } from './own-car-form';
import { carLine, ownCarBody, ownCarValue } from './own-car.model';
import { OWN_CAR, typeIn } from './own-car.testing';

describe('own car: from the server to the form and back', () => {
  it('editing without touching anything sends the same car back, complete', () => {
    const { id: _id, ...body } = OWN_CAR;
    expect(ownCarBody(ownCarValue(OWN_CAR), true)).toEqual({ ...body, chassis: '' });
  });

  it('registering, what is empty goes null and not as an empty text', () => {
    const body = ownCarBody({ ...ownCarValue(OWN_CAR), renavam: '', plateUf: '' }, false);
    expect(body).toMatchObject({ renavam: null, chassis: null, plateUf: null, hodometer: 48180 });
  });

  it('editing, clearing RENAVAM and state tells the server to erase them', () => {
    const body = ownCarBody({ ...ownCarValue(OWN_CAR), renavam: '', plateUf: '' }, true);
    expect(body).toMatchObject({ renavam: '', plateUf: '' });
  });

  it('the line of the car leaves out what is not known', () => {
    expect(carLine(OWN_CAR)).toBe('TST-5M55, 2021, 48.180 km');
    expect(carLine({ ...OWN_CAR, hodometer: null })).toBe('TST-5M55, 2021');
  });
});

describe('app-own-car-fields', () => {
  function render() {
    const form = ownCarForm();
    const fixture = TestBed.createComponent(OwnCarFields);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('fields', [...CAR_FIELDS, ...DOCUMENT_FIELDS]);
    fixture.detectChanges();
    return { form, fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('the plate keeps letters and numbers, in capitals; the km gets the dot', () => {
    const { host, form } = render();
    typeIn(host, 'own-car-plate', 'tst-5m55');
    typeIn(host, 'own-car-hodometer', '48180');
    expect(form.controls.plate.value).toBe('TST5M55');
    expect(host.querySelector<HTMLInputElement>('#own-car-hodometer')?.value).toBe('48.180');
  });

  it('says by name what is missing, in the order of the screen', () => {
    const { form } = render();
    expect(missingFields(form)).toEqual([
      'placa',
      'marca',
      'modelo',
      'ano de fabricação',
      'ano do modelo',
    ]);
  });

  it('a model year before the one of manufacture is refused on its field', () => {
    const { host, form, fixture } = render();
    form.patchValue({ ...ownCarValue(OWN_CAR), yearModel: '2018' });
    form.markAllAsTouched();
    fixture.detectChanges();
    expect(form.valid).toBe(false);
    expect(host.querySelector('#own-car-yearModel-error')?.textContent).toContain('2020 ou 2021');
  });

  it('no field has text under 16px, which makes the iPhone zoom', () => {
    const { host } = render();
    for (const el of host.querySelectorAll('input, select')) expect(el.className).toContain('text-base');
  });
});
