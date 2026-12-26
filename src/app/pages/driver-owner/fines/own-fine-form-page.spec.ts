import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { pickDate, typeIn } from '../car/own-car.testing';
import { OwnFineFormPage } from './own-fine-form-page';
import { PAID_FINE, driverFine } from './own-fines.testing';

const FINES = `${environment.apiUrl}/driver/fines`;

describe('a fine by hand', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<OwnFineFormPage>;
  let go: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const save = () => {
    host().querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  afterEach(() => fixture.destroy());

  function open(id: string | null = null): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
        { provide: DRIVER_FINANCE_TODAY, useValue: () => '2026-12-21' },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } },
        },
      ],
    });
    go = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigateByUrl = go as never;
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OwnFineFormPage);
    document.body.append(host());
    fixture.detectChanges();
  }
  function fill(): void {
    typeIn(host(), 'own-fine-description', 'Velocidade até 20% acima');
    typeIn(host(), 'own-fine-severity', 'MEDIA');
    typeIn(host(), 'own-fine-amount', '130,16');
    pickDate(fixture, 'own-fine-day', '2026-12-03');
    typeIn(host(), 'own-fine-hour', '08:15');
    pickDate(fixture, 'own-fine-due', '2027-01-12');
    fixture.detectChanges();
  }

  it('sends nothing while a required field is empty', () => {
    open();
    save();
    http.expectNone(FINES);
    expect(host().textContent).toContain('Confira os campos marcados.');
  });

  it('saves it and goes back to the list', () => {
    open();
    fill();
    expect(host().textContent).toMatch(/Média, 4 pontos/);
    expect(host().textContent).toMatch(/R\$\s104,13/);
    save();
    const req = http.expectOne({ method: 'POST', url: FINES });
    expect(req.request.body).toMatchObject({
      description: 'Velocidade até 20% acima',
      infractionDate: '2026-12-03T08:15:00',
      amountCents: 13016,
      severity: 'MEDIA',
      points: null,
      dueDate: '2027-01-12',
      status: 'PENDING',
      paidDate: null,
    });
    req.flush(driverFine());
    expect(go).toHaveBeenCalledWith('/minhas-multas');
  });

  it('a repeated one asks, and only then goes with the confirmation', () => {
    open();
    fill();
    save();
    http
      .expectOne({ method: 'POST', url: FINES })
      .flush({ code: 'FINE_DUPLICATE', message: 'x' }, { status: 409, statusText: 'x' });
    fixture.detectChanges();
    [...document.body.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Salvar mesmo assim')!
      .click();
    const again = http.expectOne({ method: 'POST', url: FINES });
    expect(again.request.body.confirmDuplicate).toBe(true);
    again.flush(driverFine());
  });

  it('with no car registered, takes him to the car', () => {
    open();
    fill();
    save();
    http
      .expectOne({ method: 'POST', url: FINES })
      .flush({ code: 'OWN_CAR_REQUIRED', message: 'Cadastre o carro.' }, { status: 409, statusText: 'x' });
    fixture.detectChanges();
    expect(host().querySelector('[data-needs-car]')?.getAttribute('href')).toBe('/meu-carro/novo');
  });

  it('a lost answer does not say it was not saved', () => {
    open();
    fill();
    save();
    http.expectOne({ method: 'POST', url: FINES }).error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(host().querySelector('[data-fine-failure]')!.textContent).toContain('não sabemos se a multa foi salva');
  });

  it.each([
    ['CANCELED', false],
    ['PENDING', true],
  ] as const)('editing a %s fine offers "Paga": %s', (status, offers) => {
    open('f-1');
    http.expectOne({ method: 'GET', url: `${FINES}/f-1` }).flush(driverFine({ status }));
    fixture.detectChanges();
    const select = host().querySelector<HTMLSelectElement>('#own-fine-status')!;
    expect(select.value).toBe(status);
    expect([...select.options].some((o) => o.value === 'PAID')).toBe(offers);
  });

  it('edits with what was there, and keeps the points of the same severity', () => {
    open('f-1');
    http.expectOne({ method: 'GET', url: `${FINES}/f-1` }).flush(driverFine({ points: 0 }));
    fixture.detectChanges();
    expect(host().querySelector<HTMLInputElement>('#own-fine-amount')!.value).toBe('130,16');
    typeIn(host(), 'own-fine-status', 'PAID');
    fixture.detectChanges();
    pickDate(fixture, 'own-fine-paid', '2026-12-20');
    save();
    const req = http.expectOne({ method: 'PUT', url: `${FINES}/f-1` });
    expect(req.request.body).toMatchObject({ points: 0, status: 'PAID', paidDate: '2026-12-20' });
    req.flush(driverFine());
  });

  it('what a lookup brought does not open to edit', () => {
    open('f-2');
    http.expectOne({ method: 'GET', url: `${FINES}/f-2` }).flush(PAID_FINE);
    expect(go).toHaveBeenCalledWith('/minhas-multas');
  });
});
