import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { beforeEach, describe, expect, it } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { FormDate } from './form-date';

@Component({
  imports: [FormDate],
  template: `<app-form-date label="Contrato" controlId="contrato" [control]="form.controls.date" [required]="true" />`,
})
class Host {
  readonly form = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
}

describe.each(LOOKS)('FormDate ($look)', ({ next }) => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...lookProviders(next)] }));

  function open() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      el,
      form: fixture.componentInstance.form,
      refresh: () => fixture.detectChanges(),
      field: () => el.querySelector<HTMLInputElement | HTMLButtonElement>('#contrato, [data-testid="contrato"]')!,
      host: () => el.querySelector('app-form-date')!,
    };
  }

  it('mostra a data do controle e avisa quando está errada, só depois de visitada', () => {
    const { form, refresh, field, el, host } = open();
    expect(host().classList.contains('ng-invalid')).toBe(true);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    form.controls.date.markAsTouched();
    refresh();
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBeTruthy();
    form.controls.date.setValue('2026-12-23');
    refresh();
    expect(host().classList.contains('ng-invalid')).toBe(false);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(next ? field().textContent?.trim() : field().value).toBe(next ? '23/12/2026' : '2026-12-23');
  });

  it('controle travado trava o campo', () => {
    const { form, refresh, field } = open();
    form.controls.date.disable();
    refresh();
    expect(field().disabled).toBe(true);
  });

  it.runIf(next)('escolher um dia no calendário grava no controle', () => {
    const { form, refresh, field } = open();
    form.controls.date.setValue('2026-12-23');
    refresh();
    field().click();
    refresh();
    const day = document.querySelector<HTMLElement>('[data-day="2026-12-10"]')!;
    day.click();
    refresh();
    expect(form.controls.date.value).toBe('2026-12-10');
    expect(form.controls.date.dirty).toBe(true);
  });
});
