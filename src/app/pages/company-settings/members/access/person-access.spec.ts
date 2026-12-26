import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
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
  const success = vi.fn();
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    success.mockReset();
    changeAccess.mockReset().mockReturnValue(of(undefined));
  });
  afterEach(() => vi.unstubAllGlobals());

  function render({ mobile = true, ...inputs }: Record<string, unknown> = {}) {
    const f = renderNext(PersonAccess, { row: person('STAFF'), callerRole: 'OWNER', ...inputs }, [
      { provide: LayoutStore, useValue: { isMobile: signal(mobile) } },
      {
        provide: CompanyMembersService,
        useValue: { accessOptions: () => of(ACCESS_OPTIONS), changeAccess },
      },
      { provide: NotificationService, useValue: { success, error: vi.fn() } },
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
    expect(root.querySelector('app-alert-banner')).not.toBeNull();
    expect(success).not.toHaveBeenCalled();
  });

  it('Equipe to Gerenciador: tells what is gained and sends only the role', () => {
    const { root, click, button } = render({ start: 'swap' });
    expect(button()?.disabled).toBe(true);
    click('[data-role-choice="MANAGER"] input');
    expect(root.querySelector('[data-person-gains]')?.textContent).toContain('Convidar e remover');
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
});
