import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessCard } from './owner-access-card';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

@Component({
  imports: [OwnerAccessCard],
  template: `<app-owner-access-card
    ownerId="o1"
    ownerName="Antônio"
    [hasCpf]="true"
    [autoInvite]="auto()"
    (autoInviteDone)="done = done + 1"
  />`,
})
class Host {
  readonly auto = signal(false);
  done = 0;
}

/**
 * O estado do acesso, o caminho único para o convite (Membros) e a revogação do acesso ativo,
 * contra o contrato HTTP real.
 */
describe('OwnerAccessCard', () => {
  const URL = `${environment.apiUrl}/owners/o1/access`;
  let http: HttpTestingController;
  const success = vi.fn();

  function setup(state: Record<string, unknown>, auto = false) {
    TestBed.resetTestingModule();
    success.mockReset();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        provideUiNextOn(),
        {
          provide: NotificationService,
          useValue: { success, error: vi.fn(), push: vi.fn(), notifications: () => [] },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.auto.set(auto);
    // No documento, para o foco do convite automático poder ser lido em `activeElement`.
    if (auto) document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    http.expectOne({ url: URL, method: 'GET' }).flush(state);
    fixture.detectChanges();
    TestBed.tick();
    const el = fixture.nativeElement as HTMLElement;
    const click = (sel: string) => {
      (el.querySelector(sel) as HTMLElement).click();
      fixture.detectChanges();
    };
    const confirm = () => {
      fixture.debugElement.query(By.directive(ConfirmDialog)).componentInstance.confirmed.emit();
      fixture.detectChanges();
    };
    return { fixture, el, click, confirm };
  }

  afterEach(() => http.verify());

  /** "Revogar acesso" mora nos 3 pontos do cartão. */
  function openMenu(click: (sel: string) => void) {
    click('app-actions-menu button');
    TestBed.tick();
  }

  /** O link leva a Membros com Proprietário e ESTE proprietário já escolhidos. */
  function inviteLink(el: HTMLElement): HTMLAnchorElement | null {
    return el.querySelector<HTMLAnchorElement>('a[data-owner-access-invite]');
  }

  it('NONE: "Sem acesso", a frase do que ele vê e UM link: Convidar em Membros', () => {
    const { el } = setup({ state: 'NONE' });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Sem acesso');
    expect(el.querySelector('[data-owner-access-scope]')?.textContent).toContain(
      'nome do motorista',
    );
    const link = inviteLink(el);
    expect(link?.textContent).toContain('Convidar em Membros');
    expect(link?.getAttribute('href')).toBe(
      '/configuracoes/membros?convidar=proprietario&proprietario=o1',
    );
  });

  it('o cartão não tem mais formulário: o e-mail e o envio moram em Membros', () => {
    const { el } = setup({ state: 'NONE' });
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('input')).toBeNull();
    http.expectNone(`${URL}/invite`);
  });

  it('INVITED: "Convite enviado", para quem e até quando, e o mesmo link para reenviar lá', () => {
    const { el } = setup({
      state: 'INVITED',
      email: 'novo@exemplo.com',
      inviteExpiresAt: '2026-12-24T10:00:00',
    });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe(
      'Convite enviado',
    );
    expect(el.textContent).toContain('Enviado para novo@exemplo.com · vale até 24/12/2026');
    expect(inviteLink(el)?.textContent).toContain('Convidar em Membros');
    expect(el.querySelector('[data-owner-access-revoke]')).toBeNull();
  });

  it('ACTIVE: revogar pede confirmação e só então chama DELETE', () => {
    const { fixture, el, click, confirm } = setup({
      state: 'ACTIVE',
      email: 'antonio@exemplo.com',
    });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Ativo');
    openMenu(click);
    click('[data-owner-access-revoke]');
    http.expectNone(URL);
    confirm();
    http.expectOne({ url: URL, method: 'DELETE' }).flush('');
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Sem acesso');
    expect(success).toHaveBeenCalledWith('Acesso revogado.');
  });

  it('falha ao revogar mantém o estado e mostra o erro', () => {
    const { fixture, el, click, confirm } = setup({ state: 'ACTIVE', email: 'a@x.com' });
    openMenu(click);
    click('[data-owner-access-revoke]');
    confirm();
    http
      .expectOne({ url: URL, method: 'DELETE' })
      .flush({ message: 'x' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Ativo');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });

  describe('vindo de um link antigo (?convidar=1)', () => {
    afterEach(() => document.body.replaceChildren());

    it('NONE: foca o link para Membros e avisa que terminou', () => {
      const { fixture, el } = setup({ state: 'NONE' }, true);
      expect(document.activeElement).toBe(inviteLink(el));
      expect(fixture.componentInstance.done).toBe(1);
    });

    it('ACTIVE: não há o que convidar, só avisa que terminou', () => {
      const { fixture, el } = setup({ state: 'ACTIVE', email: 'a@x.com' }, true);
      expect(inviteLink(el)).toBeNull();
      expect(fixture.componentInstance.done).toBe(1);
    });

    it('sem o parâmetro, nada é focado nem avisado', () => {
      const { fixture } = setup({ state: 'NONE' });
      expect(fixture.componentInstance.done).toBe(0);
    });
  });

  it('ativo: selo no cartão e "Revogar acesso" nos 3 pontos, nunca solto', () => {
    const { el, click } = setup({ state: 'ACTIVE', email: 'dono@exemplo.test' });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Ativo');
    expect(el.textContent).toContain('dono@exemplo.test');
    expect(document.querySelector('[data-owner-access-revoke]')).toBeNull();
    openMenu(click);
    expect(document.querySelector('[data-owner-access-revoke]')?.textContent).toContain(
      'Revogar acesso',
    );
  });

  it('sem acesso: o convite continua a um toque, sem ser o laranja', () => {
    const { el } = setup({ state: 'NONE' });
    expect(inviteLink(el)?.getAttribute('href')).toBe(
      '/configuracoes/membros?convidar=proprietario&proprietario=o1',
    );
    expect(inviteLink(el)?.className).not.toContain('bg-primary');
    expect(el.querySelector('app-actions-menu')).toBeNull();
  });
});
