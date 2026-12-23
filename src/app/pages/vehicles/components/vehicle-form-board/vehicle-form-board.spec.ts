import { Component, computed, signal, viewChild, type TemplateRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { DockStore } from '../../../../components/core/dock/dock.store';
import { provideUiNextOn } from '../../../../services/ui-next.testing';
import { VehicleFormBoard, type VehicleFormParts } from './vehicle-form-board';

const NAMES = [
  'plate', 'type', 'catalog', 'years', 'color', 'hodometer', 'drive', 'owner', 'renavam', 'chassis', 'uf',
  'licensing', 'files', 'purchaseDate', 'price', 'fipe', 'extras', 'more', 'returnDocs',
] as const;

const text = (value = '', required = false) =>
  new FormControl(value, { nonNullable: true, validators: required ? Validators.required : [] });

@Component({
  imports: [VehicleFormBoard],
  template: `<ng-template #part><i data-part></i></ng-template>
    <app-vehicle-form-board [parts]="parts()" [form]="form" [editing]="editing()" [activation]="activation()"
      [compact]="activation()" companyName="Locadora Exemplo" (cancelled)="cancels = cancels + 1" />`,
})
class Host {
  private readonly part = viewChild.required<TemplateRef<unknown>>('part');
  readonly parts = computed(
    () => Object.fromEntries(NAMES.map((n) => [n, this.part()])) as unknown as VehicleFormParts,
  );
  readonly editing = signal(false);
  readonly activation = signal(false);
  cancels = 0;
  readonly form = new FormGroup({
    plate: text('', true), type: text('CAR', true), brand: text('', true), model: text('', true),
    yearManufacture: text('', true), yearModel: text('', true), hodometer: text(), renavam: text(),
    chassis: text(), plateUf: text('SP'), ownerId: text(), purchasePrice: text(), color: text(),
    documentOwnerIsCompany: new FormControl(true, { nonNullable: true }),
  });
}

describe('VehicleFormBoard', () => {
  function open(set: (host: Host) => void = () => undefined) {
    TestBed.configureTestingModule({ providers: [provideUiNextOn(), provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    set(fixture.componentInstance);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const read = (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    return {
      el, read, host: fixture.componentInstance, refresh: () => fixture.detectChanges(),
      steps: () => Array.from(el.querySelectorAll('[data-step-done]')).map((s) => s.getAttribute('data-step-done')),
    };
  }

  it('diz o que falta para cadastrar e o que fica pendente, e acompanha o que se digita', () => {
    const { read, host, refresh, steps } = open();
    expect(read('[data-summary-missing]')).toContain('Placa, marca, modelo, ano de fabricação e ano do modelo');
    expect(read('[data-summary-pending]')).toContain('RENAVAM e chassi');
    expect(read('[data-doc-chip]')).toBe('2 pendentes');
    expect(steps()).toEqual(['false', 'false', 'false']);

    host.form.patchValue({ plate: 'TST1M22', brand: 'Fiat', model: 'Mobi', yearManufacture: '2023', yearModel: '2024' });
    refresh();
    expect(steps()).toEqual(['true', 'true', 'false']);
    expect(read('[data-summary-missing]')).toBe('');
    expect(read('[data-form-summary] dl')).toContain('2023 / 2024');

    host.form.patchValue({ renavam: '1', chassis: '2' });
    refresh();
    expect(steps()).toEqual(['true', 'true', 'true']);
    expect(read('[data-doc-chip]')).toBe('Completo');
  });

  it('a barra de etapas é só do cadastro; a edição fala em salvar', () => {
    const { el, read, host, refresh } = open();
    expect(el.querySelector('app-step-progress')).not.toBeNull();
    host.editing.set(true);
    refresh();
    expect(el.querySelector('app-step-progress')).toBeNull();
    expect(read('[data-summary-missing]')).toContain('Falta para salvar');
    expect(read('button[type="submit"]')).toBe('Salvar alterações');
  });

  it('cada campo entra uma vez só, no cadastro e na edição', () => {
    const { el, host, refresh } = open();
    // Tudo menos "Mais detalhes", que é só do 1º carro.
    expect(el.querySelectorAll('[data-part]')).toHaveLength(NAMES.length - 1);
    host.editing.set(true);
    refresh();
    expect(el.querySelectorAll('[data-part]')).toHaveLength(NAMES.length - 1);
  });

  it('o voltar do topo não aparece: no cadastro ele está no rodapé, no 1º carro não há voltar', () => {
    const { el, host, refresh } = open();
    const store = TestBed.inject(DockStore);
    expect(store.footerBack()).toBe(true);
    expect(el.querySelector('[data-back]')).not.toBeNull();
    host.activation.set(true);
    refresh();
    expect(store.footerBack()).toBe(true);
    expect(el.querySelector('[data-back]')).toBeNull();
  });
});
