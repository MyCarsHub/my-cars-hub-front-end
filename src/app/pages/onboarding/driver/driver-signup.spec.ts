import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { AuthService } from '../../../services/auth.service';
import { OwnCarService } from '../../../services/own-car.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { OWN_CAR, pickDate, typeIn } from '../../driver-owner/car/own-car.testing';
import { OnboardingService } from '../onboarding.service';
import { DriverSignup } from './driver-signup';

const FINISH = {
  message: 'Conta de motorista criada.',
  token: 'jwt-driver',
  companyId: 'p-1',
  companyName: 'Diego Exemplo Rocha',
  role: 'DRIVER',
};

describe('sign-up of the driver with his own car', () => {
  let fixture: ComponentFixture<DriverSignup>;
  let finishDriver: ReturnType<typeof vi.fn>;
  let applyFinishResponse: ReturnType<typeof vi.fn>;
  let create: ReturnType<typeof vi.fn>;
  let go: ReturnType<typeof vi.fn>;
  let getMe: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent?.replace(/\s+/g, ' ') ?? '';
  const settle = () => {
    fixture.detectChanges();
    vi.runAllTimers();
    fixture.detectChanges();
  };
  const press = (selector: string) => {
    host().querySelector<HTMLButtonElement>(selector)!.click();
    settle();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
    finishDriver = vi.fn().mockReturnValue(of(FINISH));
    applyFinishResponse = vi.fn();
    create = vi.fn().mockReturnValue(of(OWN_CAR));
    getMe = vi.fn().mockReturnValue(of({ companies: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideUiNextOn(),
        { provide: OnboardingService, useValue: { loading: signal(false), finishDriver } },
        {
          provide: AuthService,
          useValue: { applyFinishResponse, hydrateSession: () => of(void 0), getMe, logout: vi.fn() },
        },
        { provide: LayoutStore, useValue: { refreshTenants: vi.fn() } },
        { provide: OwnCarService, useValue: { create, get: () => of(null) } },
      ],
    });
    go = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigateByUrl = go as never;
    fixture = TestBed.createComponent(DriverSignup);
    fixture.componentRef.setInput('googleName', 'Diego Exemplo Rocha');
    settle();
  });
  afterEach(() => vi.useRealTimers());

  function fillPerson(): void {
    typeIn(host(), 'obd-cpf', '529.982.247-25');
    typeIn(host(), 'obd-phone', '(11) 98888-7777');
    typeIn(host(), 'obd-cnh', 'A1B2C3D4E5F');
    typeIn(host(), 'obd-cnh-category', 'B');
    pickDate(fixture, 'obd-cnh-expiry', '2028-08-14');
    settle();
  }
  function toCar(): void {
    fillPerson();
    press('[data-signup-next]');
  }

  it('opens on step 1 of 2, with the name of the Google account', () => {
    expect(text()).toContain('Passo 1 de 2');
    expect(text()).toContain('Veio da sua conta Google.');
    expect(host().querySelector('h2')?.textContent).toContain('Seus dados');
  });

  it('with a missing field calls nothing and says which', () => {
    press('[data-signup-next]');
    expect(finishDriver).not.toHaveBeenCalled();
    expect(text()).toContain('CPF é obrigatório.');
  });

  it('creates the account as his OWN space and goes to the car, without a way back', () => {
    toCar();
    expect(finishDriver).toHaveBeenCalledWith({
      name: 'Diego Exemplo Rocha',
      cpf: '52998224725',
      phone: '11988887777',
      licenseNumber: 'A1B2C3D4E5F',
      licenseCategory: 'B',
      licenseExpiry: '2028-08-14',
    });
    expect(applyFinishResponse).toHaveBeenCalledWith(FINISH, 'PERSONAL');
    expect(text()).toContain('Passo 2 de 2');
    expect(text()).toContain('CNH em dia, categoria B');
    expect(host().querySelector('[data-onboarding-back]')).toBeNull();
  });

  it('saves the car and shows that everything is ready, with the car of the server', () => {
    toCar();
    typeIn(host(), 'own-car-plate', 'tst5m55');
    typeIn(host(), 'own-car-brand', 'Volkswagen');
    typeIn(host(), 'own-car-model', 'Polo');
    typeIn(host(), 'own-car-yearManufacture', '2020');
    typeIn(host(), 'own-car-yearModel', '2021');
    press('[data-signup-next]');
    expect(create.mock.calls[0][0]).toMatchObject({ plate: 'TST5M55', yearModel: 2021 });
    expect(text()).toContain('Tudo pronto');
    expect(text()).toContain('Volkswagen Polo, 2021');
    expect(text()).toContain('TST-5M55');
    press('[data-signup-start]');
    expect(go).toHaveBeenCalledWith('/meu-painel/ganhos', { replaceUrl: true });
  });

  it('"Agora não" registers nothing and does not pretend there is a car', () => {
    toCar();
    press('[data-signup-later]');
    expect(create).not.toHaveBeenCalled();
    expect(text()).toContain('Tudo pronto');
    expect(text()).not.toContain('1º carro');
    expect(text()).toContain('Cadastrar o seu carro');
  });

  it('409 "você já tem conta" is on the screen and does not advance', () => {
    finishDriver.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Você já tem uma conta de motorista.' },
          }),
      ),
    );
    toCar();
    expect(text()).toContain('Você já tem uma conta de motorista.');
    expect(text()).toContain('Passo 1 de 2');
  });

  describe('the answer of the sign-up got lost', () => {
    const lost = () => throwError(() => new HttpErrorResponse({ status: 0 }));
    const mine = of({ companies: [{ companyId: 'p-1', companyName: 'D', role: 'DRIVER', kind: 'PERSONAL' }] });

    it('says that it does not know, and checks before creating again', () => {
      finishDriver.mockReturnValueOnce(lost());
      toCar();
      expect(text()).toContain('não sabemos se a sua conta foi criada');
      expect(text()).not.toMatch(/[Tt]ente (de )?nov/);
      expect(text()).toContain('Passo 1 de 2');
      getMe.mockReturnValue(mine);
      press('[data-signup-next]');
      expect(finishDriver).toHaveBeenCalledTimes(1);
      expect(text()).toContain('Passo 2 de 2');
    });

    it('it had been created: goes on by itself', () => {
      finishDriver.mockReturnValueOnce(lost());
      getMe.mockReturnValue(mine);
      toCar();
      expect(text()).toContain('Passo 2 de 2');
    });

    it('not created: the next touch checks and only then creates', () => {
      finishDriver.mockReturnValueOnce(lost());
      toCar();
      press('[data-signup-next]');
      expect(finishDriver).toHaveBeenCalledTimes(2);
      expect(text()).toContain('Passo 2 de 2');
    });

    it('the check failed too: still unknown, and nothing is sent', () => {
      finishDriver.mockReturnValueOnce(lost());
      getMe.mockReturnValue(lost());
      toCar();
      press('[data-signup-next]');
      expect(finishDriver).toHaveBeenCalledTimes(1);
      expect(text()).toContain('não sabemos se a sua conta foi criada');
    });
  });

  it('sign-up closed has its own screen, and nothing says that an account was created', () => {
    finishDriver.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 403,
            error: { code: 'INDEPENDENT_DRIVER_DISABLED', message: 'x' },
          }),
      ),
    );
    toCar();
    expect(text()).toContain('As vagas para motoristas estão fechadas');
    expect(applyFinishResponse).not.toHaveBeenCalled();
    const back = vi.fn();
    fixture.componentInstance.back.subscribe(back);
    press('[data-onboarding-back]');
    expect(back).toHaveBeenCalled();
  });
});
