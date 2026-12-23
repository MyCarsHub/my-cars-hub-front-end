import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { StepDriverAccount } from './step-driver-account';
import type { DriverOnboardingPayload } from '../onboarding.types';
import { PHONES, UNFIT_PHONES, acceptsPaste, putPhone } from '../../../utils/phone-cases.testing';

/** Motorista independente, "Seus dados": nome, CPF, telefone e CNH numa tela. */
describe('StepDriverAccount — Seus dados', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [StepDriverAccount] });
  });

  afterEach(() => vi.useRealTimers());

  function render(googleName = '') {
    const fixture = TestBed.createComponent(StepDriverAccount);
    fixture.componentRef.setInput('googleName', googleName);
    const payloads: DriverOnboardingPayload[] = [];
    const validity: boolean[] = [];
    fixture.componentInstance.formChange.subscribe((p) => payloads.push(p));
    fixture.componentInstance.isValid.subscribe((v) => validity.push(v));
    fixture.detectChanges();
    vi.runAllTimers();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, payloads, validity };
  }

  function type(host: HTMLElement, id: string, value: string): void {
    const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
  }

  it('começa inválido e traz o nome da conta Google', () => {
    const { payloads, validity } = render('Marcos Silva');
    expect(validity.at(-1)).toBe(false);
    expect(payloads.at(-1)?.name).toBe('Marcos Silva');
  });

  it('com tudo preenchido, emite o corpo limpo: só dígitos e CNH em maiúsculas', () => {
    const { host, fixture, payloads, validity } = render();
    type(host, 'obd-name', 'Marcos Silva');
    type(host, 'obd-cpf', '529.982.247-25');
    type(host, 'obd-phone', '(11) 98888-7777');
    type(host, 'obd-cnh', 'a1b2-c3d4e5f');
    type(host, 'obd-cnh-category', 'AB');
    type(host, 'obd-cnh-expiry', '2030-05-10');
    fixture.detectChanges();

    expect(validity.at(-1)).toBe(true);
    expect(payloads.at(-1)).toEqual({
      name: 'Marcos Silva',
      cpf: '52998224725',
      phone: '11988887777',
      licenseNumber: 'A1B2C3D4E5F',
      licenseCategory: 'AB',
      licenseExpiry: '2030-05-10',
    });
  });

  it.each(PHONES)('telefone %s mostra %s e emite %s', (typed, shown, digits) => {
    const { host, fixture, payloads } = render();
    const input = host.querySelector<HTMLInputElement>('#obd-phone')!;
    expect(acceptsPaste(input)).toBe(true);
    putPhone(input, typed);
    expect(input.value).toBe(shown);
    expect(fixture.componentInstance.form.controls.phone.valid).toBe(true);
    expect(payloads.at(-1)?.phone).toBe(digits);
  });

  it.each(UNFIT_PHONES)('telefone %s não vale', (typed) => {
    const { host, fixture } = render();
    putPhone(host.querySelector<HTMLInputElement>('#obd-phone')!, typed);
    expect(fixture.componentInstance.form.controls.phone.valid).toBe(false);
  });

  it('CPF com dígito errado não libera', () => {
    const { host, fixture, validity } = render('Marcos Silva');
    type(host, 'obd-cpf', '529.982.247-26');
    type(host, 'obd-phone', '(11) 98888-7777');
    type(host, 'obd-cnh', 'A1B2C3D4E5F');
    type(host, 'obd-cnh-category', 'B');
    type(host, 'obd-cnh-expiry', '2030-05-10');
    fixture.detectChanges();
    expect(validity.at(-1)).toBe(false);
  });
});
