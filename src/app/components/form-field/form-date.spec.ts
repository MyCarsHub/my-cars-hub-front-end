import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookProviders } from '../../services/ui-next.testing';
import { stubMedia } from '../core/bottom-sheet/sheet.testing';
import { FormDate } from './form-date';

@Component({
  imports: [FormDate],
  template: `<app-form-date
    label="Contrato"
    controlId="contrato"
    [control]="form.controls.date"
    [required]="true"
  />`,
})
class Host {
  readonly form = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
}

/** Onde a data se digita (o campo do navegador) e onde ela se escolhe na folha. */
const PLACES = [
  { place: 'visual de hoje', next: false, wide: false, typed: true },
  { place: 'visual novo no computador', next: true, wide: true, typed: true },
  { place: 'visual novo no celular', next: true, wide: false, typed: false },
];

describe.each(PLACES)('FormDate ($place)', ({ next, wide, typed }) => {
  beforeEach(() => {
    if (wide) stubMedia('64rem');
    TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
  });
  afterEach(() => vi.unstubAllGlobals());

  function open() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      el,
      form: fixture.componentInstance.form,
      refresh: () => fixture.detectChanges(),
      field: () =>
        el.querySelector<HTMLInputElement | HTMLButtonElement>(
          '#contrato, [data-testid="contrato"]',
        )!,
      host: () => el.querySelector('app-form-date')!,
      message: () => el.querySelector('[role="alert"]')?.textContent?.trim() ?? '',
    };
  }

  it('mostra a data do controle e avisa quando está errada, só depois de visitada', () => {
    const { form, refresh, field, host, message } = open();
    expect(host().classList.contains('ng-invalid')).toBe(true);
    expect(message()).toBe('');
    form.controls.date.markAsTouched();
    refresh();
    expect(message()).toBe('Campo obrigatório.');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    form.controls.date.setValue('2026-12-23');
    refresh();
    expect(host().classList.contains('ng-invalid')).toBe(false);
    expect(message()).toBe('');
    expect(typed ? field().value : field().textContent?.trim()).toBe(
      typed ? '2026-12-23' : '23/12/2026',
    );
  });

  it('avisa também quando a data foi mexida e apagada, como os outros campos', () => {
    const { form, refresh, message } = open();
    form.controls.date.markAsDirty();
    refresh();
    expect(message()).toBe('Campo obrigatório.');
  });

  it('controle travado trava o campo', () => {
    const { form, refresh, field } = open();
    form.controls.date.disable();
    refresh();
    expect(field().disabled).toBe(true);
  });

  it.runIf(typed)('a data se digita: 2019 sai do teclado e sair do campo marca a visita', () => {
    const { form, refresh, field, el } = open();
    const input = field() as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('Contrato');
    input.value = '2019-03-15';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    refresh();
    expect(form.controls.date.value).toBe('2019-03-15');
    expect(form.controls.date.dirty).toBe(true);
    expect(form.controls.date.touched).toBe(true);
  });

  it.runIf(typed)('apagar um pedaço da data não limpa o resto do que foi digitado', () => {
    const { form, refresh, field } = open();
    form.controls.date.setValue('2026-12-23');
    refresh();
    const input = field() as HTMLInputElement;
    input.value = '';
    const written: string[] = [];
    Object.defineProperty(input, 'value', { get: () => '', set: (v: string) => written.push(v) });
    input.dispatchEvent(new Event('input'));
    refresh();
    expect(form.controls.date.value).toBe('');
    expect(written).toEqual([]);
  });

  it.runIf(!typed)('escolher um dia no calendário grava no controle', () => {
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

  it.runIf(next)('usa o fundo dos outros campos do formulário', () => {
    expect(open().host().className).toContain('[--field-fill:var(--color-surface-muted)]');
  });
});
