import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { SessionService } from '../../../services/session.service';
import { lookProviders } from '../../../services/ui-next.testing';
import { FineLookupInvite } from './fine-lookup-invite';
import { lookupSettings } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const OFF = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' });

describe('o convite para ligar a busca automática (FineLookupInvite)', () => {
  const get = vi.fn();

  function open({ role = 'OWNER', next = true, unsaved = false, support = false } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        { provide: FineLookupSettingsService, useValue: { get } },
        { provide: ImpersonationService, useValue: { active: signal(support) } },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role, getItem: () => null } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(FineLookupInvite);
    fixture.componentRef.setInput('text', 'A busca automática está desligada');
    fixture.componentRef.setInput('unsaved', unsaved);
    fixture.detectChanges();
    return { fixture, navigate, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    get.mockReset();
  });

  it('o dono que pode ligar vai para a folha da página Multas', () => {
    get.mockReturnValue(of(OFF));
    const { el, navigate } = open();
    el.querySelector('button')!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/multas'], { queryParams: { buscar: 'ligar' } });
  });

  it.each([
    ['o gerente', { role: 'MANAGER' }],
    ['o visual de hoje', { next: false }],
    ['a sessão de suporte', { support: true }],
  ])('%s não vê nada e não gera pedido', (_who, over) => {
    get.mockReturnValue(of(OFF));
    const { el } = open(over);
    expect(el.textContent!.trim()).toBe('');
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    ['já ligada', () => of(lookupSettings())],
    ['indisponível', () => of(lookupSettings({ ...OFF, paidFrequenciesAvailable: false }))],
    ['sem resposta', () => throwError(() => new Error('500'))],
  ])('%s: não convida', (_name, answer) => {
    get.mockImplementation(answer);
    const { el } = open();
    expect(el.classList).toContain('hidden');
    expect(el.querySelector('button')).toBeNull();
  });

  it('com algo digitado pergunta antes, e ficar não sai da página', () => {
    get.mockReturnValue(of(OFF));
    const { el, fixture, navigate } = open({ unsaved: true });
    el.querySelector('button')!.click();
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    const button = (words: string) =>
      [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent!.trim() === words)!;
    button('Continuar aqui').click();
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    el.querySelector('button')!.click();
    fixture.detectChanges();
    button('Sair sem salvar').click();
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
