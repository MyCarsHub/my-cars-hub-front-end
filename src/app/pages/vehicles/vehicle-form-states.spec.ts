import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { lookProviders } from '../../services/ui-next.testing';
import { VehicleForm } from './vehicle-form';

const VEHICLE = {
  id: 'v1',
  plate: 'ABC1D23',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Mobi',
  hodometer: 1000,
  yearManufacture: 2022,
  yearModel: 2022,
};

interface Blocks {
  toggleIpva(): void;
  toggleInsurance(): void;
  toggleFinancing(): void;
}

let fixture: ComponentFixture<VehicleForm>;
afterEach(() => fixture.nativeElement.remove());

function open(next: boolean, id: string | null, query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      ...lookProviders(next),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap(id ? { id } : {}),
            queryParamMap: convertToParamMap(query),
          },
        },
      },
    ],
  });
  fixture = TestBed.createComponent(VehicleForm);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  fixture.detectChanges();
  return {
    el,
    blocks: fixture.componentInstance as unknown as Blocks,
    refresh: () => fixture.detectChanges(),
    answer: (vehicle: Record<string, unknown> = {}) => {
      TestBed.inject(HttpTestingController)
        .expectOne((r) => r.url.endsWith('/vehicles/v1'))
        .flush({ ...VEHICLE, ...vehicle });
      fixture.detectChanges();
    },
    save: () => {
      el.querySelector('form')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    },
    banner: () => el.querySelector('app-alert-banner')?.textContent?.trim() ?? '',
    focused: () =>
      document.activeElement?.closest(
        'app-ipva-installments-fields, app-insurance-form-fields, app-financing-form-fields',
      )?.tagName,
  };
}

describe('VehicleForm no visual novo', () => {
  it('1º carro: sem voltar no topo nem na barra, só o "Pular por enquanto"', () => {
    const { el } = open(true, null, { ativacao: '1' });
    expect(el.querySelector('app-back-link')).toBeNull();
    expect(TestBed.inject(DockStore).back()).toBeNull();
    expect(TestBed.inject(DockStore).footerBack()).toBe(true);
    expect(el.querySelector('[data-back]')).toBeNull();
    expect(el.querySelector('[data-activation-skip]')).not.toBeNull();
  });

  it('fora do 1º carro o voltar continua', () => {
    expect(open(true, null).el.querySelector('app-back-link')).not.toBeNull();
  });
});

