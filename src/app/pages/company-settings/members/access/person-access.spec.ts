import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubMedia } from '../../../../components/core/bottom-sheet/sheet.testing';
import { LayoutStore } from '../../../../components/core/layouts/layout.store';
import { CompanyMembersService } from '../../../../services/company-members.service';
import { NotificationService } from '../../../../services/notification.service';
import { renderNext } from '../../../../services/ui-next.testing';
import type { CompanyMemberResponse } from '../../../../types/company-member.types';
import { toMemberRow } from '../members.model';
import { ACCESS_OPTIONS } from './access-options.testing';
import { accessRights } from './access-rights';
import { PersonAccess } from './person-access';

const [financeiro, administrativo] = ACCESS_OPTIONS.startingPoints;
const person = (role: 'STAFF' | 'MANAGER', me = 'other') =>
  toMemberRow(
    {
      userId: 'u2',
      name: 'Pessoa Exemplo',
      email: 'pessoa@exemplo.test',
      role,
      memberSince: '2026-03-02T12:00:00Z',
      access:
        role === 'STAFF' ? { name: 'Financeiro', permissions: financeiro.permissions } : undefined,
    } as CompanyMemberResponse,
    me,
    1,
  );

describe('accessRights', () => {
  it.each([
    ['OWNER', 'STAFF', false, true, true],
    ['OWNER', 'MANAGER', false, false, true],
    ['MANAGER', 'STAFF', false, true, false],
    ['MANAGER', 'MANAGER', false, false, false],
    ['MANAGER', 'MANAGER', true, false, false],
    ['STAFF', 'STAFF', true, false, false],
    ['STAFF', 'STAFF', false, false, false],
    [null, 'STAFF', false, false, false],
    ['OWNER', 'OWNER', true, false, false],
    // The role in the session is older than the list: the own row still offers nothing.
    ['OWNER', 'STAFF', true, false, false],
    ['OWNER', 'MANAGER', true, false, false],
    ['OWNER', 'DRIVER', false, false, false],
    ['OWNER', 'VEHICLE_OWNER', false, false, false],
  ])('%s over %s (self: %s): edits %s, swaps %s', (caller, role, isSelf, edit, swap) => {
    expect(accessRights({ role, isSelf }, caller)).toEqual({ edit, swap });
  });
});

describe('PersonAccess', () => {
  const changeAccess = vi.fn();
  const readAgain = vi.fn();
  const success = vi.fn();
  const warning = vi.fn();
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    [success, warning].forEach((fn) => fn.mockReset());
    changeAccess.mockReset().mockReturnValue(of(true));
    readAgain.mockReset().mockReturnValue(of(true));
  });
  afterEach(() => vi.unstubAllGlobals());

  function render({ mobile = true, ...inputs }: Record<string, unknown> = {}) {
    const f = renderNext(PersonAccess, { row: person('STAFF'), callerRole: 'OWNER', ...inputs }, [
      { provide: LayoutStore, useValue: { isMobile: signal(mobile) } },
      {
        provide: CompanyMembersService,
        useValue: { accessOptions: () => of(ACCESS_OPTIONS), changeAccess, readAgain },
      },
      { provide: NotificationService, useValue: { success, warning, error: vi.fn() } },
    ]);
    const root = f.nativeElement as HTMLElement;
    const click = (css: string): void => {
      const target = document.querySelector<HTMLElement>(css);
      if (!target) throw new Error(`${css} is not on the screen`);
      target.click();
      f.detectChanges();
    };
    const choose = (area: string, level: string): void => {
      const open = [...root.querySelectorAll<HTMLElement>('[data-access-group] > button')];
      open.filter((b) => b.getAttribute('aria-expanded') === 'false').forEach((b) => b.click());
      f.detectChanges();
      click(`[data-access-area="${area}"] > button`);
      [...root.querySelectorAll<HTMLElement>('app-segmented-toggle button, [role=radio]')]
        .find((b) => b.textContent?.includes(level))
        ?.click();
      f.detectChanges();
    };
    const step = () => root.querySelector<HTMLElement>('[data-person-step]')?.dataset['personStep'];
    const button = () => root.querySelector<HTMLButtonElement>('[data-person-next]');
    return { f, root, click, choose, step, button };
  }

  it('shows the set of the person, without anything to touch', () => {
    const { root, button } = render();
    expect(root.textContent).toContain('Financeiro, desde');
    expect(root.textContent).toContain('02/03/2026');
    expect(root.querySelector('app-access-count')?.textContent).toContain('5');
    expect(root.querySelector('app-segmented-toggle, [role=switch]')).toBeNull();
    expect(button()).toBeNull();
  });

  it('nobody changes the own access: the page says who can, and offers no change', () => {
    const { root, f } = render({ row: person('MANAGER', 'u2'), callerRole: 'MANAGER' });
    expect(root.querySelector('[data-person-locked]')?.textContent).toContain(
      'Ninguém muda o próprio acesso',
    );
    root.querySelector<HTMLElement>('[data-person-menu] button')?.click();
    f.detectChanges();
    expect(document.querySelector('[data-person-edit]')).toBeNull();
    expect(document.querySelector('[data-person-swap]')).toBeNull();
    expect(document.querySelector('[data-person-remove]')?.textContent).toContain(
      'Sair desta empresa',
    );
  });

  it('changes a level: the phone reviews what is different, and only then saves', () => {
    const { root, choose, click, step, button } = render({ start: 'access' });
    expect(button()?.disabled).toBe(true);
    expect(button()?.textContent).toContain('Nada mudou ainda');
    choose('DRIVERS', 'Pode mexer');
    click('[data-person-next]');
    expect(step()).toBe('review');
    expect(changeAccess).not.toHaveBeenCalled();
    const lines = [...root.querySelectorAll('[data-access-change]')];
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toContain('Motoristas');
    click('[data-person-next]');
    expect(changeAccess).toHaveBeenCalledWith('u2', {
      role: 'STAFF',
      accessName: 'Financeiro',
      permissions: { ...financeiro.permissions, DRIVERS: 'MANAGE' },
    });
    expect(success).toHaveBeenCalledWith('Permissões de Pessoa salvas');
    expect(step()).toBe('view');
  });

  it('on a computer the changes are beside the areas, and it saves at once', () => {
    const { root, choose, click } = render({ start: 'access', mobile: false });
    choose('DRIVERS', 'Pode mexer');
    expect(root.querySelectorAll('[data-access-change]')).toHaveLength(1);
    click('[data-person-next]');
    expect(changeAccess).toHaveBeenCalledTimes(1);
  });

  it('the list reading itself again does not undo what was marked', () => {
    const { f, choose, button } = render({ start: 'access' });
    choose('DRIVERS', 'Pode mexer');
    f.componentRef.setInput('row', person('STAFF'));
    f.detectChanges();
    expect(button()?.disabled).toBe(false);
  });

  it('a refusal keeps the changes on the screen, with the words of the server', () => {
    changeAccess.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 403,
            error: { code: 'MEMBER_ACCESS_FORBIDDEN', message: 'Só o dono troca o perfil.' },
          }),
      ),
    );
    const { root, choose, click, step } = render({ start: 'access' });
    choose('DRIVERS', 'Pode mexer');
    click('[data-person-next]');
    click('[data-person-next]');
    expect(step()).toBe('review');
    expect(root.querySelectorAll('[data-access-change]')).toHaveLength(1);
    expect(root.querySelector('app-alert-banner')?.textContent).toContain(
      'Só o dono troca o perfil.',
    );
    expect(readAgain).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
  });

  it.each([
    [0, true, 'Volte e confira o acesso'],
    [0, false, 'Recarregue a página'],
    [503, true, 'Volte e confira o acesso'],
  ])(
    'a lost answer (%s, list read: %s): the result is not known, and the list is read again',
    (status, listed, what) => {
      readAgain.mockReturnValue(of(listed));
      changeAccess.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      const { root, choose, click, step, button } = render({ start: 'access' });
      choose('DRIVERS', 'Pode mexer');
      click('[data-person-next]');
      click('[data-person-next]');
      const words = root.querySelector('app-alert-banner')?.textContent ?? '';
      expect(words).toContain('A mudança pode ter sido salva.');
      expect(words).toContain(what);
      expect(words).not.toContain('Não foi possível');
      expect(readAgain).toHaveBeenCalledTimes(1);
      expect(step()).toBe('review');
      expect(button()?.disabled).toBe(false);
      expect(success).not.toHaveBeenCalled();
    },
  );

  it('saved, and the list did not come: no success over the old set, and the page closes', () => {
    changeAccess.mockReturnValue(of(false));
    const { f, click } = render({ start: 'swap' });
    const closed = vi.fn();
    f.componentInstance.closed.subscribe(closed);
    click('[data-role-choice="MANAGER"] input');
    click('[data-person-next]');
    expect(success).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(
      'Pessoa agora é Gerenciador, mas a lista não atualizou. Recarregue a página.',
    );
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('two taps before the screen changes save once', () => {
    changeAccess.mockReturnValue(NEVER);
    const { click, button } = render({ start: 'swap' });
    click('[data-role-choice="MANAGER"] input');
    button()?.click();
    button()?.click();
    expect(changeAccess).toHaveBeenCalledTimes(1);
  });

  it('while it waits the button is grey and says what is missing', () => {
    const { click, button } = render({ start: 'swap' });
    expect(button()?.textContent).toContain('Escolha o novo perfil');
    expect(button()?.className).toContain('bg-surface-strong');
    expect(button()?.className).not.toContain('bg-primary-500');
    click('[data-role-choice="MANAGER"] input');
    expect(button()?.className).toContain('bg-primary-500');
    expect(button()?.className).not.toContain('opacity-100!');
  });

  it('on a computer the button closes the summary of the access', () => {
    const { root, click } = render({ start: 'access', mobile: false });
    expect(root.querySelector('[data-person-caption]')?.textContent).toContain('Resumo do acesso');
    expect(root.querySelectorAll('[data-person-next]')).toHaveLength(1);
    expect(root.querySelector('[data-person-summary] [data-person-next]')).not.toBeNull();
    click('[data-person-back]');
    expect(root.querySelector('[data-person-caption]')).toBeNull();
  });

  it('Equipe to Gerenciador: tells what is gained and sends only the role', () => {
    const { root, click, button } = render({ start: 'swap' });
    expect(button()?.disabled).toBe(true);
    click('[data-role-choice="MANAGER"] input');
    expect(root.querySelector('[data-person-gains]')?.textContent).toContain('Convidar e remover');
    expect(root.querySelector('[data-person-kept]')?.textContent).toContain(
      'O que Pessoa já fez continua na atividade',
    );
    click('[data-person-next]');
    expect(changeAccess).toHaveBeenCalledWith('u2', { role: 'MANAGER' });
    expect(success).toHaveBeenCalledWith('Pessoa agora é Gerenciador');
  });

  it('Gerenciador to Equipe: starts from a point, and the review tells what is lost', () => {
    const { root, click, button, step } = render({ row: person('MANAGER'), start: 'swap' });
    click('[data-role-choice="STAFF"] input');
    expect(button()?.disabled).toBe(true);
    click('[data-start="Administrativo"] input');
    click('[data-person-next]');
    expect(step()).toBe('access');
    click('[data-person-next]');
    expect(root.querySelector('[data-access-change]')?.textContent).toContain('só vê');
    click('[data-person-next]');
    expect(changeAccess).toHaveBeenCalledWith('u2', {
      role: 'STAFF',
      accessName: 'Administrativo',
      permissions: administrativo.permissions,
    });
    expect(success).toHaveBeenCalledWith('Pessoa agora é Administrativo');
  });

  it('Equipe to another starting point: the review compares with what the person has today', () => {
    const { root, click, button, step } = render({ start: 'swap' });
    click('[data-role-choice="STAFF"] input');
    expect(button()?.textContent).toContain('Escolha por onde começar');
    click('[data-start="Administrativo"] input');
    expect(button()?.disabled).toBe(false);
    click('[data-person-next]');
    expect(step()).toBe('access');
    expect(button()?.disabled).toBe(false);
    click('[data-person-next]');
    expect(step()).toBe('review');
    const lines = [...root.querySelectorAll('[data-access-change]')].map((l) => l.textContent);
    expect(lines[0]).toContain('Financeiro');
    expect(lines[0]).toContain('Administrativo');
    expect(lines.length).toBeGreaterThan(1);
    click('[data-person-next]');
    expect(changeAccess).toHaveBeenCalledWith('u2', {
      role: 'STAFF',
      accessName: 'Administrativo',
      permissions: administrativo.permissions,
    });
  });

  it('Equipe from the point the person already has: nothing changed, and back returns to the choice', () => {
    const { click, button, step } = render({ start: 'swap' });
    click('[data-role-choice="STAFF"] input');
    click('[data-start="Financeiro"] input');
    click('[data-person-next]');
    expect(button()?.textContent).toContain('Nada mudou ainda');
    expect(button()?.disabled).toBe(true);
    click('[data-person-back]');
    expect(step()).toBe('swap');
  });

  it('Gerenciador over Gerenciador says that it is the role of today', () => {
    const { click, button } = render({ row: person('MANAGER'), start: 'swap' });
    click('[data-role-choice="MANAGER"] input');
    expect(button()?.disabled).toBe(true);
    expect(button()?.textContent).toContain('Este já é o perfil de hoje');
  });
});
