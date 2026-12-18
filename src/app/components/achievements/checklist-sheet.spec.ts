import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChecklistSheet } from './checklist-sheet';
import { BOTTOM_SHEET_LEAVE_MS } from '../core/bottom-sheet/bottom-sheet';
import { VEHICLE_LOOKUPS } from '../../pages/vehicles/vehicle-lookups.flags';
import type { CompanyAchievements } from '../../types/achievements.types';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

@Component({
  imports: [ChecklistSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-checklist-sheet [data]="data()" [isOwner]="owner()" (closed)="closed.set(true)" />`,
})
class Host {
  readonly data = signal<CompanyAchievements>(starter());
  readonly owner = signal(true);
  readonly closed = signal(false);
}

/** Empresa nova: só a conta feita, passo 2 agora, os dois lembretes pendentes. */
function starter(): CompanyAchievements {
  return {
    level: {
      code: 'STARTER',
      name: 'Locadora iniciante',
      next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['FIRST_RENTAL'] },
    },
    checklist: {
      steps: [
        { code: 'FIRST_VEHICLE', done: false },
        { code: 'FIRST_DRIVER', done: false },
        { code: 'FIRST_RENTAL', done: false },
      ],
      completed: false,
    },
    reminders: [
      { code: 'AUTO_CHARGE', done: false },
      { code: 'COMPANY_PROFILE', done: false },
    ],
    seals: [],
  };
}

/** Pranchas `ChkACelFolha` / `ChkADeskFolha` (canvas "Checklist: onde fica", 08/12). */
describe('ChecklistSheet — os 4 passos e o "Quando puder" numa folha', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function render(opts: { plateLookup?: boolean } = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([{ path: '**', component: StubPage }]),
        {
          provide: VEHICLE_LOOKUPS,
          useValue: { fipeCatalog: false, plateLookup: opts.plateLookup ?? false },
        },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('é a app-bottom-sheet de sempre, tamanho lg, com o título e o subtítulo de antes', () => {
    const { host } = render();
    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.className).toContain('lg:max-w-2xl');
    const title = dialog.querySelector('h2')!;
    expect(title.textContent!.trim()).toBe('Comece por aqui');
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);
    expect(dialog.textContent).toContain('Quatro passos até o primeiro aluguel.');
    expect(host.querySelector('[data-testid="bottom-sheet-close"]')).not.toBeNull();
  });

  it('empresa nova: "Passo 2 de 4", 25%, conta feita e o carro agora', () => {
    const { host } = render();
    const sheet = host.querySelector('[data-checklist-sheet]')!;
    const bar = sheet.querySelector('app-step-progress')!;
    expect(bar.classList).toContain('rc-evo--list');
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 2 de 4');
    expect(sheet.textContent).toContain('25%');
    expect(Array.from(bar.querySelectorAll('.rc-evb i')).map((i) => i.className)).toEqual([
      'done',
      'current',
      'todo',
      'todo',
    ]);

    const titles = Array.from(sheet.querySelectorAll('h3')).map((h) => h.textContent!.trim());
    expect(titles).toEqual([
      '1. Criar sua conta',
      '2. Cadastrar o 1º carro',
      '3. Cadastrar o 1º motorista',
      '4. Criar o 1º aluguel',
    ]);

    const account = sheet.querySelector('[data-step="ACCOUNT"]')!;
    expect(account.textContent).toContain('Feito');
    expect(account.textContent).toContain('Seus dados e os da empresa.');
    expect(account.querySelector('a')).toBeNull();

    const car = sheet.querySelector('[data-step="FIRST_VEHICLE"]')!;
    expect(car.textContent).toContain('Agora');
    const cta = car.querySelector('a')!;
    expect(cta.classList).toContain('pr');
    expect(cta.getAttribute('href')).toBe('/veiculos/novo?ativacao=1');
    expect(cta.textContent!.trim()).toBe('Cadastrar carro');
    // a dica do motorista só aparece quando ele é o passo atual
    expect(sheet.querySelector('[data-step="FIRST_DRIVER"]')!.textContent).not.toContain(
      'Com o motorista cadastrado',
    );
    expect(sheet.querySelector('[data-step="FIRST_DRIVER"] a')!.getAttribute('href')).toBe(
      '/motoristas/novo?ativacao=1',
    );
    const rental = sheet.querySelector('[data-step="FIRST_RENTAL"] a')!;
    expect(rental.getAttribute('href')).toBe('/alugueis/novo?ativacao=1');
    expect(rental.classList).not.toContain('pr');
  });

  it('carro feito: "Passo 3 de 4", 50%, o motorista é o atual com a dica', () => {
    const { fixture, host } = render();
    const data = starter();
    data.checklist.steps[0] = { code: 'FIRST_VEHICLE', done: true };
    fixture.componentInstance.data.set(data);
    fixture.detectChanges();
    const sheet = host.querySelector('[data-checklist-sheet]')!;
    expect(sheet.querySelector('app-step-progress')!.getAttribute('aria-valuetext')).toBe(
      'Passo 3 de 4',
    );
    expect(sheet.textContent).toContain('50%');
    const driver = sheet.querySelector('[data-step="FIRST_DRIVER"]')!;
    expect(driver.textContent).toContain('Agora');
    expect(driver.textContent).toContain('Com o motorista cadastrado, você já cria o aluguel.');
    expect(driver.querySelector('a')!.classList).toContain('pr');
  });

  it('"Quando puder": Asaas e dados da empresa, depois dos passos, com link', () => {
    const { host } = render();
    const later = host.querySelector('[data-reminders]')!;
    expect(later.textContent).toContain('Quando puder');
    expect(later.textContent).toContain('Não conta nos passos e não trava nada.');
    const asaas = later.querySelector('[data-reminder="AUTO_CHARGE"]')!;
    expect(asaas.querySelector('b')!.textContent).toBe('Ligar a cobrança automática (Asaas)');
    expect(asaas.getAttribute('href')).toBe('/configuracoes/integracoes/asaas');
    const profile = later.querySelector('[data-reminder="COMPANY_PROFILE"]')!;
    expect(profile.querySelector('b')!.textContent).toBe('Completar os dados da empresa');
    expect(profile.getAttribute('href')).toBe('/configuracoes');
    const steps = host.querySelector('[data-step="FIRST_RENTAL"]')!;
    expect(steps.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('gerente não vê "Completar os dados da empresa" (só o dono salva), mas vê o do Asaas', () => {
    const { fixture, host } = render();
    fixture.componentInstance.owner.set(false);
    fixture.detectChanges();
    expect(host.querySelector('[data-reminder="AUTO_CHARGE"]')).not.toBeNull();
    expect(host.querySelector('[data-reminder="COMPANY_PROFILE"]')).toBeNull();
  });

  it('lembretes feitos (ou back-end sem o campo): sem o "Quando puder", os passos ficam', () => {
    const { fixture, host } = render();
    const data = starter();
    data.reminders = [
      { code: 'AUTO_CHARGE', done: true },
      { code: 'COMPANY_PROFILE', done: true },
    ];
    fixture.componentInstance.data.set(data);
    fixture.detectChanges();
    expect(host.querySelector('[data-reminders]')).toBeNull();
    expect(host.querySelector('[data-step="FIRST_VEHICLE"]')).not.toBeNull();
  });

  it('busca pela placa desligada (hoje): o passo do carro não promete a placa', () => {
    const { host } = render();
    const car = host.querySelector('[data-step="FIRST_VEHICLE"]')!;
    expect(car.textContent).toContain('Só os dados básicos. O resto fica para depois.');
    expect(car.textContent).not.toContain('placa');
  });

  it('busca pela placa ligada: volta o texto da prancha', () => {
    const { host } = render({ plateLookup: true });
    expect(host.querySelector('[data-step="FIRST_VEHICLE"]')!.textContent).toContain(
      'Digite a placa e o resto vem preenchido.',
    );
  });

  it('um passo leva a outra tela: a folha fecha (avisa depois da saída)', async () => {
    const { fixture } = render();
    vi.useFakeTimers();
    void TestBed.inject(Router).navigateByUrl('/motoristas/novo');
    vi.advanceTimersByTime(BOTTOM_SHEET_LEAVE_MS);
    expect(fixture.componentInstance.closed()).toBe(true);
  });

  it('o X fecha a folha', () => {
    const { fixture, host } = render();
    vi.useFakeTimers();
    host.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    vi.advanceTimersByTime(BOTTOM_SHEET_LEAVE_MS);
    expect(fixture.componentInstance.closed()).toBe(true);
  });
});
