import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ownerRadio } from '../../components/vehicle-owner-picker/owner-picker.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { VehicleForm } from './vehicle-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/** FIX-0983: proprietário digitado e não cadastrado trava o salvar do carro. */
describe.each([
  ['visual de hoje', false],
  ['visual novo', true],
])('VehicleForm: proprietário só digitado (%s)', (_name, next) => {
  let host: HTMLElement | null = null;

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => host?.remove());

  function open() {
    TestBed.configureTestingModule({
      providers: [
        ...(next ? [provideUiNextOn()] : []),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'v1' }), queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(VehicleForm);
    const el = fixture.nativeElement as HTMLElement;
    host = el;
    document.body.append(el);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url.endsWith('/vehicles/v1'))
      .flush({
        id: 'v1', plate: 'ABC1D23', type: 'CAR', brand: 'Fiat', model: 'Mobi', hodometer: 1000,
        yearManufacture: 2022, yearModel: 2022, documentOwnerIsCompany: true,
      });
    fixture.detectChanges();
    const click = (selector: string) => {
      el.querySelector<HTMLElement>(selector)?.click();
      fixture.detectChanges();
    };
    const type = (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    ownerRadio(el, 'THIRD_PARTY').click();
    fixture.detectChanges();
    click('[data-owner-new]');
    type('[data-quick-name]', 'Nova Dona');
    const submit = () => {
      el.querySelector('form')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    return { el, fixture, click, type, submit };
  }

  const BANNER = 'Verifique os campos destacados';

  it('o foco vai ao nome digitado; um campo inválido acima vem primeiro', () => {
    const { el, type, submit } = open();
    submit();
    expect(el.textContent).toContain(BANNER);
    expect(document.activeElement?.id).toBe('veiculo-quick-name');
    type('#veiculo-plate', '');
    submit();
    expect(document.activeElement?.id).toBe('veiculo-plate');
  });

  it('outro erro no proprietário, vindo do servidor, leva o foco ao seletor', () => {
    const { fixture, submit } = open();
    fixture.componentInstance['form'].controls.ownerId.setErrors({ server: 'Proprietário inválido.' });
    fixture.detectChanges();
    submit();
    const focused = document.activeElement as HTMLElement | null;
    expect(focused?.id || focused?.dataset['testid']).toBe('veiculo-owner-select');
  });

  it('voltar para "Da minha empresa" tira o aviso do topo', () => {
    const { el, fixture, submit } = open();
    submit();
    expect(el.textContent).toContain(BANNER);
    ownerRadio(el, 'COMPANY').click();
    fixture.detectChanges();
    expect(el.querySelector('app-vehicle-owner-picker')).toBeNull();
    expect(el.textContent).not.toContain(BANNER);
  });
});
