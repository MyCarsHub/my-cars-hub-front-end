import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { OwnCar } from '../../../types/own-car.types';
import { OwnCarFormPage } from './own-car-form-page';
import { OWN_CAR, typeIn } from './own-car.testing';

const URL = `${environment.apiUrl}/driver/vehicle`;

describe('own car form page', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<OwnCarFormPage>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent?.replace(/\s+/g, ' ') ?? '';

  function open(car: OwnCar | null) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(OwnCarFormPage);
    fixture.detectChanges();
    http.expectOne(URL).flush(car, car ? {} : { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    return go;
  }
  const save = () => {
    host().querySelector<HTMLButtonElement>('[data-form-save]')!.click();
    fixture.detectChanges();
  };
  function fill() {
    typeIn(host(), 'own-car-plate', 'TST5M55');
    typeIn(host(), 'own-car-brand', 'Volkswagen');
    typeIn(host(), 'own-car-model', 'Polo');
    typeIn(host(), 'own-car-yearManufacture', '2020');
    typeIn(host(), 'own-car-yearModel', '2021');
  }

  it('registers with only what is required, and goes to Meu carro', () => {
    const go = open(null);
    fill();
    save();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ plate: 'TST5M55', type: 'CAR', hodometer: null });
    req.flush(OWN_CAR, { status: 201, statusText: 'Created' });
    expect(go).toHaveBeenCalledWith('/meu-carro');
  });

  it('missing fields: nothing is sent and each one says what it needs', () => {
    open(null);
    save();
    http.expectNone(URL);
    expect(text()).toContain('Informe a placa.');
    expect(text()).toContain('Informe a marca.');
  });

  it('editing opens filled and sends the car complete', () => {
    open(OWN_CAR);
    expect(host().querySelector<HTMLInputElement>('#own-car-plate')?.value).toBe('TST5M55');
    typeIn(host(), 'own-car-color', 'Preto');
    save();
    const req = http.expectOne(`${URL}/car-1`);
    expect(req.request.body).toMatchObject({ color: 'Preto', ipvaAmount: 144000, renavam: '12345678901' });
    req.flush(OWN_CAR);
  });

  describe('the answer of the save got lost', () => {
    const lose = (method: string, url = URL) => {
      http.expectOne({ method, url }).error(new ProgressEvent('error'), { status: 0 });
      fixture.detectChanges();
    };
    const readCar = (car: OwnCar | null) => {
      http
        .expectOne({ method: 'GET', url: URL })
        .flush(car, car ? {} : { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
    };

    it('it had been saved: finds it and goes on', () => {
      const go = open(null);
      fill();
      save();
      lose('POST');
      readCar(OWN_CAR);
      expect(go).toHaveBeenCalledWith('/meu-carro');
    });

    it('not found yet: says that it does not know, and checks before registering again', () => {
      const go = open(null);
      fill();
      save();
      lose('POST');
      readCar(null);
      expect(text()).toContain('não sabemos se o carro foi salvo');
      expect(text()).not.toMatch(/[Tt]ente de novo/);
      typeIn(host(), 'own-car-color', 'Preto');
      save();
      http.expectNone({ method: 'POST', url: URL });
      readCar(OWN_CAR);
      // It is there after all: what he typed since then goes as a change of that car.
      const req = http.expectOne({ method: 'PUT', url: `${URL}/car-1` });
      expect(req.request.body).toMatchObject({ color: 'Preto' });
      req.flush(OWN_CAR);
      expect(go).toHaveBeenCalledWith('/meu-carro');
    });

    it('checked and not there: registers', () => {
      open(null);
      fill();
      save();
      lose('POST');
      lose('GET');
      expect(text()).toContain('não sabemos se o carro foi salvo');
      save();
      readCar(null);
      http.expectOne({ method: 'POST', url: URL });
    });

    it('in a change, saving again repeats nothing', () => {
      open(OWN_CAR);
      save();
      lose('PUT', `${URL}/car-1`);
      expect(text()).toContain('não sabemos se a mudança foi salva');
      save();
      http.expectOne({ method: 'PUT', url: `${URL}/car-1` });
    });
  });

  it('a repeated plate is shown on the plate, and what was typed stays', () => {
    open(null);
    fill();
    save();
    http
      .expectOne(URL)
      .flush(
        { message: 'Dados inválidos', fieldErrors: { plate: 'Placa já cadastrada.' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(host().querySelector('#own-car-plate-error')?.textContent).toContain('Placa já cadastrada.');
    expect(host().querySelector<HTMLInputElement>('#own-car-model')?.value).toBe('Polo');
  });
});
