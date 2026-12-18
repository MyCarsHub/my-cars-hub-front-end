import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { SessionService } from '../../services/session.service';
import { OnboardingNextStep, OnboardingSaved } from './onboarding-next-step';
import { ONBOARDING_NEXT_STATE_KEY } from './onboarding-path';

@Component({
  imports: [OnboardingNextStep],
  template: `<app-onboarding-next-step
    [saved]="saved()"
    [savedVehicle]="{ brand: 'FIAT', model: 'MOBI', plate: 'ABC1D23' }"
    savedVehicleId="v-1"
    savedDriverId="d-1"
    savedDriverName="JOÃO PEREIRA"
  />`,
})
class Host {
  readonly saved = signal<OnboardingSaved>('vehicle');
}

@Component({
  imports: [OnboardingNextStep],
  template: `<app-onboarding-next-step saved="rental" [justSaved]="true" />`,
})
class JustSavedHost {}

const API = environment.apiUrl;
const ACHIEVEMENTS = `${API}/companies/me/achievements`;

describe('OnboardingNextStep — cartão de próximo passo (OnbUnProx*)', () => {
  let http: HttpTestingController;

  function setup(saved: OnboardingSaved, armed = true) {
    vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue(
      armed ? { [ONBOARDING_NEXT_STATE_KEY]: true } : {},
    );
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.saved.set(saved);
    fixture.detectChanges();
    return fixture;
  }

  function answer(vehicles: number, drivers: number, rentals: number, ids = false) {
    http.expectOne((r) => r.url === `${API}/vehicles` && r.params.get('sold') === null).flush({
      content: vehicles
        ? [{ ...(ids ? { id: 'v-9' } : {}), brand: 'FIAT', model: 'MOBI', plate: 'ABC1D23' }]
        : [],
      page: 0,
      size: 1,
      total: vehicles,
    });
    if (vehicles === 0) {
      http
        .expectOne((r) => r.url === `${API}/vehicles` && r.params.get('sold') === 'true')
        .flush({ content: [], page: 0, size: 1, total: 0 });
    }
    http.expectOne(`${API}/drivers?size=1`).flush({
      content: drivers ? [{ ...(ids ? { id: 'd-9' } : {}), name: 'MARIA SOUZA' }] : [],
      page: 0,
      size: 1,
      total: drivers,
    });
    http.expectOne(`${API}/rentals?size=1`).flush({ content: [], page: 0, size: 1, total: rentals });
  }

  function text(fixture: { nativeElement: HTMLElement }): string {
    return fixture.nativeElement.textContent?.replace(/\s+/g, ' ') ?? '';
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'empresa-a');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('sem o state da tela de cadastro: nada na tela e nenhuma consulta', () => {
    const fixture = setup('vehicle', false);
    http.expectNone(() => true);
    expect(fixture.nativeElement.querySelector('[data-testid="onboarding-next"]')).toBeNull();
  });

  it('carro salvo, sem motorista: Passo 3 de 4, cadastrar o 1º motorista', () => {
    const fixture = setup('vehicle');
    answer(1, 0, 0);
    fixture.detectChanges();

    const t = text(fixture);
    expect(t).toContain('Próximo: cadastrar o 1º motorista');
    expect(t).toContain('Carro salvo');
    expect(t).toContain('Passo 3 de 4');
    expect(t).toContain('Com o motorista cadastrado, você já cria o aluguel.');
    const cta = fixture.nativeElement.querySelector('[data-testid="onboarding-cta"]') as HTMLAnchorElement;
    expect(cta.textContent?.trim()).toBe('Cadastrar motorista');
    expect(cta.getAttribute('href')).toBe('/motoristas/novo?ativacao=1');
    const bar = fixture.nativeElement.querySelector('app-onboarding-path-bar') as HTMLElement;
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 3 de 4: Cadastrar o 1º motorista');
    expect(bar.querySelectorAll('i.done').length).toBe(2);
    expect(bar.querySelectorAll('i.current').length).toBe(1);
  });

  it('motorista salvo, com carro e sem aluguel: Passo 4 de 4 com a frase dos dois', () => {
    const fixture = setup('driver');
    answer(1, 1, 0);
    fixture.detectChanges();

    const t = text(fixture);
    expect(t).toContain('Próximo: criar o 1º aluguel');
    expect(t).toContain('Motorista salvo');
    expect(t).toContain('Passo 4 de 4');
    expect(t).toContain('João Pereira e o Fiat Mobi ABC-1D23 já estão cadastrados.');
    const cta = fixture.nativeElement.querySelector('[data-testid="onboarding-cta"]') as HTMLAnchorElement;
    expect(cta.textContent?.trim()).toBe('Criar aluguel');
    // O motorista salvo já vem escolhido; a lista sem id não escolhe o carro.
    expect(cta.getAttribute('href')).toBe('/alugueis/novo?driverId=d-1&ativacao=1');
  });

  it('motorista salvo: "Criar aluguel" leva o motorista salvo e o 1º carro (auditoria 15/12, #3)', () => {
    const fixture = setup('driver');
    answer(1, 1, 0, true);
    fixture.detectChanges();

    const cta = fixture.nativeElement.querySelector('[data-testid="onboarding-cta"]') as HTMLAnchorElement;
    expect(cta.getAttribute('href')).toBe('/alugueis/novo?vehicleId=v-9&driverId=d-1&ativacao=1');
  });

  it('carro salvo: "Criar aluguel" leva o carro salvo e o 1º motorista (auditoria 15/12, #3)', () => {
    const fixture = setup('vehicle');
    answer(1, 1, 0, true);
    fixture.detectChanges();

    const cta = fixture.nativeElement.querySelector('[data-testid="onboarding-cta"]') as HTMLAnchorElement;
    expect(cta.getAttribute('href')).toBe('/alugueis/novo?vehicleId=v-1&driverId=d-9&ativacao=1');
  });

  it('carro salvo com motorista já cadastrado: Passo 4 abre o aluguel com o carro escolhido', () => {
    const fixture = setup('vehicle');
    answer(1, 1, 0);
    fixture.detectChanges();

    expect(text(fixture)).toContain('Maria Souza e o Fiat Mobi ABC-1D23 já estão cadastrados.');
    const cta = fixture.nativeElement.querySelector('[data-testid="onboarding-cta"]') as HTMLAnchorElement;
    expect(cta.getAttribute('href')).toBe('/alugueis/novo?vehicleId=v-1&ativacao=1');
  });

  it('caminho já feito (há aluguel): nenhum cartão', () => {
    const fixture = setup('vehicle');
    answer(2, 1, 3);
    fixture.detectChanges();
    expect(text(fixture).trim()).toBe('');
  });

  it('motorista antes do carro: nenhum cartão (o canvas não tem esse caso)', () => {
    const fixture = setup('driver');
    answer(0, 1, 0);
    fixture.detectChanges();
    expect(text(fixture).trim()).toBe('');
  });

  it('1º aluguel: cartão de caminho completo; sem a chave dos selos, sem selo nem links', () => {
    const fixture = setup('rental');
    answer(1, 1, 1);
    fixture.detectChanges();

    const t = text(fixture);
    expect(t).toContain('Você completou os 4 passos.');
    expect(t).toContain('Caminho completo');
    expect(t).not.toContain('Selo conquistado');
    expect(fixture.nativeElement.querySelector('[data-testid="onboarding-seals"]')).toBeNull();
    const bar = fixture.nativeElement.querySelector('app-onboarding-path-bar') as HTMLElement;
    expect(bar.querySelectorAll('i.done').length).toBe(4);
  });

  it('1º aluguel com a chave COMPANY_ACHIEVEMENTS: selo, Nível 2 e "Ver os selos"', () => {
    TestBed.inject(SessionService).setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS']));
    const fixture = setup('rental');
    answer(1, 1, 1);
    // o passo salvo atualiza o checklist do menu
    http.expectOne(ACHIEVEMENTS);
    fixture.detectChanges();

    const t = text(fixture);
    expect(t).toContain('Selo conquistado');
    expect(t).toContain('Primeiro aluguel');
    expect(t).toContain('Você completou os 4 passos e chegou ao Nível 2: Locadora ativa.');
    const link = fixture.nativeElement.querySelector('[data-testid="onboarding-seals"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/configuracoes#selos');
  });

  it('segundo aluguel em diante: nenhum cartão', () => {
    const fixture = setup('rental');
    answer(1, 1, 2);
    fixture.detectChanges();
    expect(text(fixture).trim()).toBe('');
  });

  it('"Ver os 4 passos" só com a chave do checklist', () => {
    TestBed.inject(SessionService).setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS']));
    const fixture = setup('vehicle');
    answer(1, 0, 0);
    http.expectOne(ACHIEVEMENTS);
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('[data-testid="onboarding-steps-link"]') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Ver os 4 passos');
    expect(link.getAttribute('href')).toBe('/dashboard');
    // leva a marca de uma vez que faz o Dashboard abrir a folha dos passos
    const nav = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    link.click();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][1]?.state).toEqual({ openChecklistSheet: true });
  });

  it('erro numa das consultas: nenhum cartão, sem quebrar a tela', () => {
    const fixture = setup('vehicle');
    http.expectOne(`${API}/drivers?size=1`).flush({ content: [], page: 0, size: 1, total: 0 });
    http.expectOne(`${API}/rentals?size=1`).flush({ content: [], page: 0, size: 1, total: 0 });
    http.expectOne((r) => r.url === `${API}/vehicles`).flush({}, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(text(fixture).trim()).toBe('');
  });

  it('justSaved (o "Aluguel criado" que não navega) arma o cartão sem o state', () => {
    vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue({});
    const fixture = TestBed.createComponent(JustSavedHost);
    fixture.detectChanges();
    answer(1, 1, 1);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Você completou os 4 passos.');
  });

  it('passo salvo com a chave: o checklist do menu busca de novo (também no "Aluguel criado", que não navega)', () => {
    TestBed.inject(SessionService).setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS']));
    vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue({});
    const fixture = TestBed.createComponent(JustSavedHost);
    fixture.detectChanges();
    http.expectOne(ACHIEVEMENTS);
    answer(1, 1, 1);
    fixture.detectChanges();
    http.expectNone(ACHIEVEMENTS);
  });

  it('sem a chave ou sem passo salvo: nenhum GET do checklist', () => {
    setup('vehicle', false);
    http.expectNone(ACHIEVEMENTS);
  });

  it('mostra uma vez só: apaga a chave do history.state (Voltar e recarga não trazem o cartão)', () => {
    const location = TestBed.inject(Location);
    vi.spyOn(location, 'getState').mockReturnValue({ [ONBOARDING_NEXT_STATE_KEY]: true, navigationId: 3 });
    vi.spyOn(location, 'path').mockReturnValue('/veiculos/v-1');
    const replace = vi.spyOn(location, 'replaceState').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    answer(1, 0, 0);
    fixture.detectChanges();

    expect(text(fixture)).toContain('Próximo: cadastrar o 1º motorista');
    expect(replace).toHaveBeenCalledWith('/veiculos/v-1', '', { navigationId: 3 });
  });

  it('sem o state, não mexe no histórico', () => {
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    setup('vehicle', false);
    expect(replace).not.toHaveBeenCalled();
  });
});
