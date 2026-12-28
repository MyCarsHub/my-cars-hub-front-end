import { type HttpContext, HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { stubMedia } from '../../../../components/core/bottom-sheet/sheet.testing';
import { LayoutStore } from '../../../../components/core/layouts/layout.store';
import { CompanyMembersService } from '../../../../services/company-members.service';
import { OWNED_HTTP_ERRORS } from '../../../../services/http-errors.context';
import { InviteShareService } from '../../../../services/invite-share.service';
import { InvitesService } from '../../../../services/invites.service';
import { NotificationService } from '../../../../services/notification.service';
import { renderNext } from '../../../../services/ui-next.testing';
import { INVITE_UNKNOWN } from '../invite-failure';
import type { InviteStart } from '../invite-sheet';
import { toMemberRow } from '../members.model';
import { ACCESS_OPTIONS } from './access-options.testing';
import { TeamInvite } from './team-invite';

const LINK = 'https://exemplo.test/convite?token=abc';
const [financeiro, administrativo] = ACCESS_OPTIONS.startingPoints;
const member = (role: string) =>
  toMemberRow(
    {
      userId: 'u2',
      name: 'Pessoa Exemplo',
      email: 'pessoa@exemplo.test',
      role: role as 'MANAGER',
      memberSince: '2026-03-02T12:00:00Z',
    },
    'u1',
    1,
  );

describe('TeamInvite', () => {
  const create = vi.fn();
  const list = vi.fn();
  const accessOptions = vi.fn();
  const openWhatsApp = vi.fn();
  const toast = vi.fn();
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    toast.mockReset();
    list.mockReset().mockReturnValue(of([]));
    openWhatsApp.mockReset().mockReturnValue(true);
    accessOptions.mockReset().mockReturnValue(of(ACCESS_OPTIONS));
    create
      .mockReset()
      .mockImplementation((body: object) =>
        of({ ...body, id: 'i1', status: 'PENDING', acceptUrl: LINK }),
      );
  });
  afterEach(() => vi.unstubAllGlobals());

  function render({ mobile = true, ...inputs }: Record<string, unknown> = {}) {
    const f = renderNext(TeamInvite, { companyName: 'Empresa Exemplo', ...inputs }, [
      { provide: LayoutStore, useValue: { isMobile: signal(mobile) } },
      { provide: CompanyMembersService, useValue: { accessOptions } },
      { provide: InvitesService, useValue: { create, list } },
      { provide: InviteShareService, useValue: { openWhatsApp } },
      { provide: NotificationService, useValue: { error: toast, success: vi.fn() } },
    ]);
    const handed: InviteStart[] = [];
    f.componentInstance.handOff.subscribe((start) => handed.push(start));
    const existing = vi.fn();
    f.componentInstance.existing.subscribe(existing);
    const root = f.nativeElement as HTMLElement;
    const q = <E extends HTMLElement>(css: string): E => {
      const found = root.querySelector<E>(css);
      if (!found) throw new Error(`${css} is not on the screen`);
      return found;
    };
    const click = (css: string): void => {
      q(css).click();
      f.detectChanges();
    };
    const button = () => q<HTMLButtonElement>('[data-team-next]');
    const next = (): void => click('[data-team-next]');
    const fill = (id: string, value: string): void => {
      const field = q<HTMLInputElement>('#' + id);
      field.value = value;
      field.dispatchEvent(new Event('input'));
      f.detectChanges();
    };
    const person = (): void => {
      fill('invite-name', 'Pessoa Exemplo');
      fill('invite-email', 'pessoa@exemplo.test');
      fill('invite-cpf', '52998224725');
      fill('invite-phone', '11999990000');
    };
    const step = () => q('[data-team-step]').dataset['teamStep'];
    return { f, root, q, click, button, next, fill, person, step, handed, existing };
  }

  it('starts at Equipe, with the starting points of the server and the first one marked', () => {
    const { root, q } = render();
    expect(q<HTMLInputElement>('[data-role-choice="STAFF"] input').checked).toBe(true);
    const starts = [...root.querySelectorAll<HTMLElement>('[data-start]')];
    expect(starts.map((s) => s.dataset['start'])).toEqual(['Financeiro', 'Administrativo', '']);
    expect(starts[0].querySelector('input')?.checked).toBe(true);
    expect(root.textContent).toContain('Gerenciador');
    expect(root.textContent).not.toContain('Gerente');
  });

  it('a starting point that only the server knows is offered too, with what it does', () => {
    accessOptions.mockReturnValue(
      of({
        ...ACCESS_OPTIONS,
        startingPoints: [{ name: 'Recepção', permissions: administrativo.permissions }],
      }),
    );
    const { q } = render();
    expect(q('[data-start="Recepção"]').textContent).toContain('mexe em carros');
  });

  it.each([financeiro, administrativo])('$name: goes as the server gave it', (point) => {
    const { click, next, person, step, handed } = render();
    click(`[data-start="${point.name}"] input`);
    next();
    expect(step()).toBe('access');
    next();
    person();
    next();
    expect(step()).toBe('arrival');
    expect(create).not.toHaveBeenCalled();
    next();
    const [body, context] = create.mock.calls[0] as [unknown, HttpContext];
    // The sheet says every refusal itself: no toast on top of it.
    expect(context.get(OWNED_HTTP_ERRORS)).toBe(true);
    expect(body).toEqual({
      email: 'pessoa@exemplo.test',
      role: 'STAFF',
      name: 'Pessoa Exemplo',
      cpf: '52998224725',
      phone: '11999990000',
      accessName: point.name,
      permissions: point.permissions,
    });
    expect(handed[0]).toMatchObject({
      step: 'sent',
      sees: { title: `Entra como ${point.name}` },
    });
  });

  it('from zero: the name is asked for, a level is changed and the whole set is sent', () => {
    const { root, click, next, fill, person, step } = render();
    click('[data-start=""] input');
    next();
    next();
    expect(step()).toBe('access');
    expect(root.textContent).toContain('Dê um nome a este acesso.');
    const name = root.querySelector<HTMLInputElement>('app-access-name-card input');
    if (!name) throw new Error('no name');
    fill(name.id, 'Recepção');
    click('[data-access-group="Dia a dia"] > button');
    click('[data-access-area="DRIVERS"] > button');
    const levels = [
      ...root.querySelectorAll<HTMLElement>('app-segmented-toggle button, [role=radio]'),
    ];
    levels.find((b) => b.textContent?.includes('Pode mexer'))?.click();
    next();
    person();
    next();
    next();
    const body = create.mock.calls[0][0] as {
      accessName: string;
      permissions: Record<string, string>;
    };
    expect(body.accessName).toBe('Recepção');
    expect(body.permissions['DRIVERS']).toBe('MANAGE');
    expect(body.permissions['CHARGES']).toBe('NONE');
    expect(Object.keys(body.permissions)).toHaveLength(ACCESS_OPTIONS.permissions.length);
  });

  it('"não vê" is offered only where the server allows it', () => {
    const { root, click, next } = render();
    next();
    click('[data-access-group="Dia a dia"] > button');
    const words = () => root.querySelector('app-segmented-toggle')?.textContent ?? '';
    click('[data-access-area="VEHICLES"] > button');
    expect(words()).not.toContain('Não vê');
    click('[data-access-area="NOTES"] > button');
    expect(words()).toContain('Não vê');
  });

  it('an act with a key of its own is there only while its area is at "pode mexer"', () => {
    const { root, click, next } = render();
    click('[data-start="Administrativo"] input');
    next();
    click('[data-access-group="Dinheiro"] > button');
    click('[data-access-area="CHARGES"] > button');
    expect(root.querySelector('[data-access-act="CHARGE_RETRY"]')).toBeNull();
    click('[data-access-group="Dia a dia"] > button');
    click('[data-access-area="VEHICLES"] > button');
    expect(root.querySelector('[data-access-act="VEHICLE_SELL"]')).not.toBeNull();
  });

  it('warns, before sending, about the login of each one, and asks for no Google account', () => {
    const { q, next, person } = render();
    next();
    next();
    person();
    next();
    const warning = q('[data-invite-login]').textContent ?? '';
    // This invite always goes with the CPF, which is enough to accept it.
    expect(warning).not.toContain('Google');
    expect(warning).toContain('Cada um precisa do próprio acesso');
    expect(q('[data-invite-preview]').textContent).toContain('Empresa Exemplo convidou você');
    expect(q('[data-invite-preview]').textContent).toContain(
      'Pessoa, você entra como Financeiro: mexe em',
    );
  });

  it('opens WhatsApp with the link, and not when it was turned off', () => {
    const { q, next, person } = render();
    next();
    next();
    person();
    next();
    next();
    expect(openWhatsApp).toHaveBeenCalledWith(LINK, 'Empresa Exemplo');

    TestBed.resetTestingModule();
    openWhatsApp.mockClear();
    const off = render();
    off.next();
    off.next();
    off.person();
    off.next();
    off.click('app-invite-preview app-switch-row [role=switch]');
    off.next();
    expect(create).toHaveBeenCalledTimes(2);
    expect(openWhatsApp).not.toHaveBeenCalled();
    expect(q).toBeDefined();
  });

  it('a manager has no permissions to choose and none is sent', () => {
    const { click, next, person, step } = render();
    click('[data-role-choice="MANAGER"] input');
    next();
    expect(step()).toBe('person');
    person();
    next();
    next();
    expect(create.mock.calls[0][0]).toEqual({
      email: 'pessoa@exemplo.test',
      role: 'MANAGER',
      name: 'Pessoa Exemplo',
      cpf: '52998224725',
      phone: '11999990000',
    });
  });

  it('from Equipe back to Gerenciador: the set that was put together is not sent', () => {
    const { click, next, person } = render();
    next();
    next();
    person();
    click('[data-team-back]');
    click('[data-team-back]');
    click('[data-role-choice="MANAGER"] input');
    next();
    next();
    next();
    expect(create).toHaveBeenCalledTimes(1);
    const body = create.mock.calls[0][0] as Record<string, unknown>;
    expect(body['role']).toBe('MANAGER');
    expect(body).not.toHaveProperty('permissions');
    expect(body).not.toHaveProperty('accessName');
  });

  it.each([true, false])('two taps before the screen changes send once (phone: %s)', (mobile) => {
    create.mockReturnValue(NEVER);
    const { q, next, person } = render({ mobile });
    next();
    next();
    person();
    if (mobile) next();
    q('[data-team-next]').click();
    q('[data-team-next]').click();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('Back waits for the answer of the send', () => {
    create.mockReturnValue(NEVER);
    const { q, next, person } = render();
    next();
    next();
    person();
    next();
    next();
    expect(q<HTMLButtonElement>('[data-team-back]').disabled).toBe(true);
  });

  describe('the page is left while the invite is on its way', () => {
    function sendAndLeave() {
      const answer = new Subject<object>();
      create.mockReturnValue(answer);
      const { f, next, person, handed } = render();
      next();
      next();
      person();
      next();
      next();
      expect(create).toHaveBeenCalledTimes(1);
      f.destroy();
      return { answer, handed };
    }

    it('sent: WhatsApp does not open over the page the person is on now', () => {
      const { answer, handed } = sendAndLeave();
      answer.next({ id: 'i1', email: 'pessoa@exemplo.test', role: 'STAFF', acceptUrl: LINK });
      expect(openWhatsApp).not.toHaveBeenCalled();
      expect(handed).toEqual([]);
      expect(toast).not.toHaveBeenCalled();
    });

    it.each([
      [503, INVITE_UNKNOWN, 1],
      [403, 'Só o dono convida a equipe.', 0],
    ])('failed (%s): a toast says it', (status, words, reads) => {
      const { answer } = sendAndLeave();
      answer.error(
        new HttpErrorResponse({ status, error: { message: 'Só o dono convida a equipe.' } }),
      );
      expect(toast.mock.calls).toEqual([[words]]);
      expect(list).toHaveBeenCalledTimes(reads);
    });
  });

  it.each([0, 504])(
    'a lost answer (%s): does not say it was not sent, and the list is read again',
    (status) => {
      create.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      const { q, next, person, step, handed } = render();
      next();
      next();
      person();
      next();
      next();
      expect(step()).toBe('person');
      const words = q('app-alert-banner').textContent ?? '';
      expect(words).toContain('O convite pode ter sido enviado.');
      expect(words).not.toContain('Não foi possível');
      expect(q<HTMLInputElement>('#invite-email').value).toBe('pessoa@exemplo.test');
      expect(list).toHaveBeenCalledTimes(1);
      expect(handed).toEqual([]);
      expect(toast).not.toHaveBeenCalled();
    },
  );

  it('an invite that is already waiting: says it with the words of the server', () => {
    create.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              code: 'INVITE_DUPLICATE',
              message: 'Já existe um convite pendente para este e-mail.',
            },
          }),
      ),
    );
    const { root, q, next, person, step } = render({ members: [member('STAFF')] });
    next();
    next();
    person();
    next();
    next();
    expect(step()).toBe('person');
    expect(q('app-alert-banner').textContent).toContain('Já existe um convite pendente');
    expect(root.querySelector('[data-existing-member]')).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('a button that waits is grey and says why', () => {
    accessOptions.mockReturnValue(NEVER);
    const { click, button } = render();
    expect(button().textContent).toContain('Esperando as permissões');
    expect(button().disabled).toBe(true);
    expect(button().className).toContain('bg-surface-strong');
    expect(button().className).not.toContain('bg-primary-500');
    click('[data-role-choice="MANAGER"] input');
    expect(button().disabled).toBe(false);
    expect(button().className).toContain('bg-primary-500');
  });

  it.each([
    ['who moves', 'smooth', ''],
    ['who asked for less motion', 'auto', '(prefers-reduced-motion: reduce)'],
  ])('what opens is brought into view: %s, %s', (_who, behavior, media) => {
    vi.unstubAllGlobals();
    if (media) stubMedia(media);
    else stubMedia('no-query');
    const { click, next } = render();
    next();
    const seen: unknown[] = [];
    Element.prototype.scrollIntoView = function (this: HTMLElement, how) {
      seen.push([this.dataset['accessGroup'] ?? this.dataset['accessArea'], how]);
    };
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, 'scrollIntoView'));
    click('[data-access-group="Dia a dia"] > button');
    click('[data-access-area="VEHICLES"] > button');
    click('[data-access-area="VEHICLES"] > button');
    const how = { block: 'nearest', behavior };
    expect(seen).toEqual([
      ['Dia a dia', how],
      ['VEHICLES', how],
    ]);
  });

  it('driver and vehicle owner go on in the sheet of always', () => {
    const { click, next, handed } = render();
    click('[data-role-choice="DRIVER"] input');
    next();
    click('[data-role-choice="VEHICLE_OWNER"] input');
    next();
    expect(handed).toEqual([{ step: 'driver' }, { step: 'owner', ownerId: null }]);
  });

  const refuse = () =>
    create.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'INVITE_ALREADY_MEMBER', message: 'Essa pessoa já tem acesso.' },
          }),
      ),
    );

  it.each([
    ['OWNER', 'MANAGER', true],
    ['OWNER', 'STAFF', true],
    ['MANAGER', 'STAFF', true],
    ['MANAGER', 'MANAGER', false],
    ['OWNER', 'DRIVER', false],
  ])('who is already in: %s inviting a %s, offers "Trocar acesso": %s', (caller, role, offered) => {
    refuse();
    const row = member(role);
    const { root, click, next, person, step, existing } = render({
      members: [row],
      callerRole: caller,
    });
    next();
    next();
    person();
    next();
    next();
    expect(step()).toBe('person');
    expect(root.textContent).toContain('Essa pessoa já tem acesso.');
    expect(root.querySelector<HTMLInputElement>('#invite-name')?.value).toBe('Pessoa Exemplo');
    expect(!!root.querySelector('[data-existing-member]')).toBe(offered);
    if (!offered) return;
    click('[data-existing-member]');
    expect(existing).toHaveBeenCalledWith(row);
  });

  it('without the permissions, Equipe waits and can ask again; the manager does not wait', () => {
    accessOptions.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { root, click, button } = render();
    expect(button().disabled).toBe(true);
    accessOptions.mockReturnValue(of(ACCESS_OPTIONS));
    click('[data-role-choice="MANAGER"] input');
    expect(button().disabled).toBe(false);
    click('[data-role-choice="STAFF"] input');
    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Tentar novamente'))
      ?.click();
    TestBed.tick();
    expect(button().disabled).toBe(false);
  });

  it('on a computer the preview is beside the steps and the form sends by itself', () => {
    const { root, next, person } = render({ mobile: false });
    const caption = () => root.querySelector('[data-team-caption]')?.textContent?.trim();
    const goes = () =>
      [...root.querySelectorAll('[data-team-next]')].map((b) =>
        b.closest('[data-team-main]') ? 'left' : b.closest('[data-team-summary]') ? 'right' : '?',
      );
    expect(root.querySelector('[data-invite-preview]')).not.toBeNull();
    expect([caption(), goes()]).toEqual(['Assim o convite chega', ['left']]);
    next();
    expect([caption(), goes()]).toEqual(['Resumo do acesso', ['right']]);
    next();
    expect([caption(), goes()]).toEqual(['Assim o convite chega', ['left']]);
    person();
    next();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('going back keeps what was marked and typed', () => {
    const { root, click, next, person, step, q } = render();
    next();
    next();
    person();
    click('[data-team-back]');
    expect(step()).toBe('access');
    next();
    expect(q<HTMLInputElement>('#invite-email').value).toBe('pessoa@exemplo.test');
    expect(root.querySelectorAll('[role=alert]')).toHaveLength(0);
  });
});
