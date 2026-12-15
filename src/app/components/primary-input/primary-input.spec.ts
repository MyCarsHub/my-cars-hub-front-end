import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { beforeEach, describe, expect, it } from 'vitest';

import { FormField } from '../form-field/form-field';
import { PrimaryInput } from './primary-input';

@Component({
  imports: [PrimaryInput, ReactiveFormsModule],
  template: `
    <app-primary-input label="Marca" [formControl]="brand" />
    <app-primary-input label="Modelo" [formControl]="model" />
    <app-primary-input
      label="E-mail"
      type="email"
      inputId="meu-email"
      autocomplete="off"
      inputMode="email"
      [invalid]="emailInvalid()"
      [describedBy]="emailInvalid() ? 'email-erro' : null"
      [formControl]="email"
    />
  `,
})
class StandaloneHost {
  readonly brand = new FormControl('');
  readonly model = new FormControl('');
  readonly email = new FormControl('');
  readonly emailInvalid = signal(false);
}

@Component({
  imports: [PrimaryInput, FormField, ReactiveFormsModule],
  template: `
    <app-form-field controlId="motorista-nome" hint="Como no documento" [control]="name">
      <app-primary-input label="Nome" [required]="true" [formControl]="name" />
    </app-form-field>
  `,
})
class FieldHost {
  readonly name = new FormControl('', { nonNullable: true, validators: [Validators.required] });
}

describe('PrimaryInput', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  function inputs(fixture: ComponentFixture<unknown>): HTMLInputElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('input'));
  }

  it('liga o rótulo ao campo com ids únicos (auditoria 15/12, #7)', () => {
    const fixture = TestBed.createComponent(StandaloneHost);
    fixture.detectChanges();
    const [brand, model] = inputs(fixture);
    expect(brand.id).not.toBe('');
    expect(brand.id).not.toBe(model.id);
    const label = (fixture.nativeElement as HTMLElement).querySelector(`label[for="${brand.id}"]`);
    expect(label?.textContent?.trim()).toBe('Marca');
  });

  it('16px e alvo de 48px: o iOS não dá zoom no foco', () => {
    const fixture = TestBed.createComponent(StandaloneHost);
    fixture.detectChanges();
    const [brand] = inputs(fixture);
    expect(brand.classList).toContain('text-base');
    expect(brand.classList).toContain('min-h-12');
  });

  it('repassa autocomplete, inputmode e o id explícito; sem eles, nenhum atributo', () => {
    const fixture = TestBed.createComponent(StandaloneHost);
    fixture.detectChanges();
    const [brand, , email] = inputs(fixture);
    expect(email.id).toBe('meu-email');
    expect(email.getAttribute('autocomplete')).toBe('off');
    expect(email.getAttribute('inputmode')).toBe('email');
    expect(email.type).toBe('email');
    expect(brand.hasAttribute('autocomplete')).toBe(false);
    expect(brand.hasAttribute('inputmode')).toBe(false);
  });

  it('fora de um app-form-field: aria-invalid e aria-describedby vêm das entradas', () => {
    const fixture = TestBed.createComponent(StandaloneHost);
    fixture.detectChanges();
    const email = inputs(fixture)[2];
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    expect(email.hasAttribute('aria-describedby')).toBe(false);

    fixture.componentInstance.emailInvalid.set(true);
    fixture.detectChanges();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('email-erro');
  });

  it('dentro de um app-form-field: usa o id do campo e liga a dica, depois o erro', () => {
    const fixture = TestBed.createComponent(FieldHost);
    fixture.detectChanges();
    const input = inputs(fixture)[0];
    const root = fixture.nativeElement as HTMLElement;
    expect(input.id).toBe('motorista-nome');
    expect(root.querySelector('label[for="motorista-nome"]')?.textContent?.trim()).toBe('Nome*');
    expect(input.getAttribute('aria-describedby')).toBe('motorista-nome-hint');
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(input.hasAttribute('aria-invalid')).toBe(false);

    // Sair do campo vazio marca "tocado": o erro aparece e fica ligado ao campo.
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(fixture.componentInstance.name.touched).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('motorista-nome-error');
    expect(root.querySelector('#motorista-nome-error')?.getAttribute('role')).toBe('alert');
  });

  it('escreve e lê o valor (ControlValueAccessor)', () => {
    const fixture = TestBed.createComponent(StandaloneHost);
    fixture.componentInstance.brand.setValue('Fiat');
    fixture.detectChanges();
    const [brand] = inputs(fixture);
    expect(brand.value).toBe('Fiat');
    brand.value = 'VW';
    brand.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.brand.value).toBe('VW');
  });
});
