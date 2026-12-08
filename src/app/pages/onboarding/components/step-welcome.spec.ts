import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';

import { StepWelcome, WelcomeDestination } from './step-welcome';

/**
 * Bem-vindo, já no Passo 2 de 4 (canvas "Onboarding: passos unificados (07/12)",
 * OnbUnBemVindo). A conta já existe quando esta tela abre: as duas ações só escolhem o destino.
 */
describe('StepWelcome — próximo é o Passo 2 de 4', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [StepWelcome] });
  });

  function render() {
    const fixture = TestBed.createComponent(StepWelcome);
    fixture.componentRef.setInput('trialUntil', '21/12');
    fixture.componentRef.setInput('trialVehicles', 3);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const emitted: WelcomeDestination[] = [];
    fixture.componentInstance.choose.subscribe((d) => emitted.push(d));
    return { fixture, host, emitted };
  }

  function buttonByText(host: HTMLElement, text: string): HTMLButtonElement | null {
    return (
      Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(text)) ??
      null
    );
  }

  function squash(text: string | null | undefined): string {
    return (text ?? '').replace(/\s+/g, ' ').trim();
  }

  it('diz que o passo 1 está feito e aponta o passo 2, com heading focável', () => {
    const { host } = render();

    expect(host.querySelector('h2[tabindex="-1"]')?.textContent?.trim()).toBe(
      'Sua conta está pronta',
    );
    expect(squash(host.textContent)).toContain(
      'Passo 1 de 4 feito. Agora é o passo 2: cadastrar o primeiro carro da sua frota.',
    );
    expect(host.textContent).not.toContain('Falta um passo');
  });

  it('mostra a linha do teste com a data e o limite recebidos', () => {
    const { host } = render();
    expect(squash(host.querySelector('[data-trial-line]')?.textContent)).toBe(
      'Teste grátis até 21/12, com até 3 veículos.',
    );
  });

  it('o atalho diz "Cadastrar o 1º carro" com a frase nova, e não há "Voltar"', () => {
    const { host } = render();
    const cta = buttonByText(host, 'Cadastrar o 1º carro');
    expect(cta).not.toBeNull();
    expect(squash(cta?.textContent)).toContain('Só a placa e o básico. O resto fica para depois.');
    expect(buttonByText(host, 'Voltar')).toBeNull();
  });

  it('a ação principal escolhe o veículo', () => {
    const { host, emitted } = render();
    buttonByText(host, 'Cadastrar o 1º carro')!.click();
    expect(emitted).toEqual(['vehicle']);
  });

  it('"Pular por enquanto" escolhe o painel', () => {
    const { host, emitted } = render();
    buttonByText(host, 'Pular por enquanto')!.click();
    expect(emitted).toEqual(['dashboard']);
  });
});
