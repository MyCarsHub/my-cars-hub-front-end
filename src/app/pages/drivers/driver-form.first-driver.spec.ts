import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';

@Component({ template: '' })
class Blank {}

/** Prancha OnbMotorista (15/12): o 1º motorista do caminho abre compacto, com "Passo 3 de 4". */
describe.each(LOOKS)('DriverForm — 1º motorista (modo compacto) ($look)', ({ next }) => {
  let harness: RouterTestingHarness;

  async function open(url: string): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([
          { path: 'motoristas/novo', component: DriverForm },
          { path: 'dashboard', component: Blank },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl(url);
    harness.detectChanges();
  }

  afterEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const q = (sel: string) => dom().querySelector(sel);
  const skip = next ? '[data-form-skip]' : '[data-testid="driver-first-skip"]';

  it('com ?ativacao=1: barra "Passo 3 de 4", só Identidade, Contato e CNH, e "Mais dados" fechado', async () => {
    await open('/motoristas/novo?ativacao=1');
    expect(q('[data-testid="driver-first-path"]')?.textContent).toContain('Passo 3 de 4');
    expect(q('[data-testid="create-progress"]')).toBeNull();
    expect(q('#motorista-card-identidade')).not.toBeNull();
    expect(q('#motorista-card-contato')).not.toBeNull();
    expect(q('#motorista-card-cnh')).not.toBeNull();
    for (const hidden of ['#motorista-rg', '#motorista-nacionalidade', '#motorista-estado-civil']) {
      expect(q(hidden)).toBeNull();
    }
    for (const card of ['endereco', 'terceiros', 'documentos', 'status']) {
      expect(q(`#motorista-card-${card}`)).toBeNull();
    }
    expect(q('[data-testid="driver-more-data"]')?.textContent).toContain('Opcional');
    expect(q(skip)?.textContent?.trim()).toBe('Pular por enquanto');
  });

  it('"Preencher agora" abre o formulário inteiro', async () => {
    await open('/motoristas/novo?ativacao=1');
    (q('[data-testid="driver-more-open"]') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(q('[data-testid="driver-more-data"]')).toBeNull();
    expect(q('#motorista-rg')).not.toBeNull();
    expect(q('#motorista-card-endereco')).not.toBeNull();
    expect(q('#motorista-card-status')).not.toBeNull();
    // A barra do caminho fica até salvar: a pessoa continua no passo 3.
    expect(q('[data-testid="driver-first-path"]')).not.toBeNull();
  });

  it('"Pular por enquanto" vai ao painel', async () => {
    await open('/motoristas/novo?ativacao=1');
    (q(skip) as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/dashboard');
  });

  it('sem ?ativacao=1 nada muda: formulário inteiro, Cancelar e sem a barra do caminho', async () => {
    await open('/motoristas/novo');
    expect(q('[data-testid="driver-first-path"]')).toBeNull();
    expect(q('[data-testid="driver-more-data"]')).toBeNull();
    expect(q('#motorista-rg')).not.toBeNull();
    expect(q('#motorista-card-status')).not.toBeNull();
    expect(q(skip)).toBeNull();
    expect(dom().textContent).toContain('Cancelar');
  });
});
