import { type HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { InvitesService } from '../../../services/invites.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import type { CreateInviteResponse } from '../../../types/invite.types';
import type { OwnerAccessStatus } from '../../../types/owner-access.types';
import { INVITE_UNKNOWN } from './invite-failure';
import { OwnerInviteForm } from './owner-invite-form';
import { type OwnerInvite, OwnerInviteSend } from './owner-invite-send';

@Component({
  imports: [OwnerInviteForm],
  providers: [OwnerInviteSend],
  template: `<app-owner-invite-form ownerId="ow1" (submitted)="send($event)" />`,
})
class Host {
  private readonly invite = inject(OwnerInviteSend);
  readonly created: CreateInviteResponse[] = [];
  /** As the sheet does, with the form always on screen. */
  protected send(invite: OwnerInvite): void {
    this.invite.send(invite, {
      opening: { who: invite.name, current: () => true, replaced: () => false },
      created: (created) => this.created.push(created),
    });
  }
}

const OWNER = {
  id: 'ow1',
  fullName: 'Antônio Ribeiro',
  cpfMasked: '***.***.**4-56',
  cnpjMasked: null,
  email: 'antonio@exemplo.com',
};

/** The owner e-mail step of the Members invite sheet, against the owner access contract. */
describe('OwnerInviteForm', () => {
  const list = vi.fn(() => of([]));
  beforeEach(() => list.mockClear());

  function setup(
    status: OwnerAccessStatus,
    invite: ReturnType<typeof vi.fn> = vi.fn(() => of({ id: 'i1', email: 'x' })),
    owner: Record<string, unknown> = OWNER,
    next = false,
  ) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        { provide: OwnersService, useValue: { get: () => of({ owner, vehicles: [] }) } },
        {
          provide: OwnerAccessService,
          useValue: { status: () => of(status), inviteWithLink: invite },
        },
        { provide: InvitesService, useValue: { list } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const submit = () => {
      el.querySelector('[data-owner-invite-email-form]')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    return { fixture, el, submit, invite };
  }

  it('NONE: quem, "Sem acesso" e o e-mail do cadastro num campo de 16px', () => {
    const { el } = setup({ state: 'NONE' });
    expect(el.querySelector('[data-owner-invite-who]')?.textContent).toContain('Antônio Ribeiro');
    expect(el.querySelector('[data-owner-invite-state]')?.textContent?.trim()).toBe('Sem acesso');
    const input = el.querySelector<HTMLInputElement>('[data-owner-invite-email]');
    expect(input?.value).toBe('antonio@exemplo.com');
    expect(input?.className).toContain('text-base');
    expect(input?.className).toContain('min-h-12');
    expect(el.querySelector('[data-owner-invite-send]')?.textContent).toContain('Enviar convite');
  });

  it('INVITED: começa com o e-mail do convite pendente e oferece enviar de novo', () => {
    const { el } = setup({
      state: 'INVITED',
      email: 'pendente@exemplo.com',
      inviteExpiresAt: '2026-12-24T10:00:00',
    });
    expect(el.querySelector<HTMLInputElement>('[data-owner-invite-email]')?.value).toBe(
      'pendente@exemplo.com',
    );
    expect(el.textContent).toContain('válido até 24/12/2026');
    expect(el.querySelector('[data-owner-invite-send]')?.textContent).toContain('Enviar de novo');
  });

  describe.each(LOOKS)('proprietário só com CNPJ ($look)', ({ next }) => {
    const CNPJ_ONLY = { ...OWNER, cpfMasked: null, cnpjMasked: '**.***.***/****-81' };
    const LINE = 'Sem CPF no cadastro, ele entra com a conta Google deste e-mail.';
    const described = (el: HTMLElement) => {
      const id = el.querySelector('[data-owner-invite-email]')?.getAttribute('aria-describedby');
      return el.querySelector(`[id="${id}"]`)?.textContent;
    };
    const scope = (el: HTMLElement) => el.querySelector('[data-owner-invite-scope]')?.textContent;

    it.each(['NONE', 'INVITED'] as const)('%s: avisa da conta Google antes de enviar, sem travar', (state) => {
      const { el, submit, invite } = setup({ state, email: 'a@exemplo.com' }, undefined, CNPJ_ONLY, next);
      expect(described(el)).toContain(LINE);
      submit();
      expect(invite).toHaveBeenCalledTimes(1);
    });

    it.each(['NONE', 'INVITED', 'ACTIVE'] as const)('%s: a folha inteira só fala do Google', (state) => {
      const { el } = setup({ state, email: 'a@exemplo.com' }, undefined, CNPJ_ONLY, next);
      expect(scope(el)).toContain('Ele entra com Google, e só consulta:');
      expect(el.textContent).not.toContain('código');
    });

    it('com CPF no cadastro o aviso não aparece, e a frase diz as duas entradas', () => {
      const { el } = setup({ state: 'NONE' }, undefined, OWNER, next);
      expect(el.textContent).not.toContain('conta Google');
      expect(scope(el)).toContain('Ele entra com Google ou com CPF e um código no e-mail, e só consulta:');
    });
  });

  it('ACTIVE: sem formulário, diz que ele já entra e leva ao proprietário', () => {
    const { el } = setup({ state: 'ACTIVE', email: 'antonio@exemplo.com' });
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('[data-owner-invite-active]')?.textContent).toContain(
      'já entra na área dele com antonio@exemplo.com',
    );
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/proprietarios/ow1');
  });

  it('envia o e-mail aparado e entrega a resposta (com o link) a quem hospeda', () => {
    const invite = vi.fn(() =>
      of({ id: 'i1', email: 'novo@exemplo.com', acceptUrl: 'https://x/convite?t=1' }),
    );
    const { fixture, el, submit } = setup({ state: 'NONE' }, invite);
    const input = el.querySelector<HTMLInputElement>('[data-owner-invite-email]');
    if (!input) throw new Error('o campo de e-mail nao esta na tela');
    input.value = ' novo@exemplo.com ';
    input.dispatchEvent(new Event('input'));
    submit();
    expect(invite).toHaveBeenCalledWith('ow1', 'novo@exemplo.com', expect.anything());
    expect(fixture.componentInstance.created[0]?.acceptUrl).toBe('https://x/convite?t=1');
  });

  it('e-mail inválido não chama a API e diz o motivo', () => {
    const { el, submit, invite } = setup({ state: 'NONE' });
    const input = el.querySelector<HTMLInputElement>('[data-owner-invite-email]');
    if (!input) throw new Error('o campo de e-mail nao esta na tela');
    input.value = 'sem-arroba';
    input.dispatchEvent(new Event('input'));
    submit();
    expect(invite).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Informe um e-mail válido.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('409 do proprietário mostra a causa do servidor, não a frase genérica de convite', () => {
    const invite = vi.fn(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Este usuário já é membro da empresa.' },
          }),
      ),
    );
    const { fixture, el, submit } = setup({ state: 'NONE' }, invite);
    submit();
    expect(el.textContent).toContain('Este usuário já é membro da empresa.');
    expect(fixture.componentInstance.created).toHaveLength(0);
    expect(list).not.toHaveBeenCalled();
  });

  it.each([0, 502])(
    'resposta perdida (%s): diz que o convite pode ter ido, e a lista é relida',
    (status) => {
      const invite = vi.fn(() => throwError(() => new HttpErrorResponse({ status, error: null })));
      const { el, submit } = setup({ state: 'NONE' }, invite);
      submit();
      expect(el.textContent).toContain(INVITE_UNKNOWN);
      expect(el.textContent).not.toContain('Não foi possível');
      expect(list).toHaveBeenCalledTimes(1);
      // O aviso geral ("Tente novamente") não fala por cima do formulário.
      const [, , context] = invite.mock.calls[0] as unknown as [string, string, HttpContext];
      expect(context.get(OWNED_HTTP_ERRORS)).toBe(true);
    },
  );
});
