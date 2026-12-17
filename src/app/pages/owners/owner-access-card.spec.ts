import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessCard } from './owner-access-card';

@Component({
  imports: [OwnerAccessCard],
  template: `<app-owner-access-card
    ownerId="o1"
    ownerName="Antônio"
    [ownerEmail]="email()"
    [autoInvite]="auto()"
    (autoInviteDone)="done = done + 1"
  />`,
})
class Host {
  readonly email = signal<string | null>('antonio@exemplo.com');
  readonly auto = signal(false);
  done = 0;
}

/** Convidar, reenviar e revogar o acesso do proprietário, contra o contrato HTTP real. */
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
        provideNoopAnimations(),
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
    // O fixture não está no documento: clicar no submit não dispara o `submit` do form.
    const submit = () => {
      el.querySelector('[data-owner-access-form]')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    return { fixture, el, click, confirm, submit };
  }

  afterEach(() => http.verify());

  it('NONE: "Sem acesso", a frase do que ele vê e o botão Convidar', () => {
    const { el } = setup({ state: 'NONE' });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Sem acesso');
    expect(el.querySelector('[data-owner-access-scope]')?.textContent).toContain(
      'nome do motorista',
    );
    expect(el.querySelector('[data-owner-access-invite]')).not.toBeNull();
  });

  it('Convidar abre com o e-mail do cadastro (editável, 16px) e envia o editado', () => {
    const { fixture, el, click, submit } = setup({ state: 'NONE' });
    click('[data-owner-access-invite]');
    const input = el.querySelector('[data-owner-access-email]') as HTMLInputElement;
    expect(input.value).toBe('antonio@exemplo.com');
    expect(input.className).toContain('text-base');
    input.value = 'novo@exemplo.com';
    input.dispatchEvent(new Event('input'));
    submit();
    const post = http.expectOne({ url: `${URL}/invite`, method: 'POST' });
    expect(post.request.body).toEqual({ email: 'novo@exemplo.com' });
    post.flush({ id: 'i1' }, { status: 201, statusText: 'Created' });
    http.expectOne({ url: URL, method: 'GET' }).flush({
      state: 'INVITED',
      email: 'novo@exemplo.com',
      inviteExpiresAt: '2026-12-24T10:00:00',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe(
      'Convite enviado',
    );
    expect(el.textContent).toContain('Enviado para novo@exemplo.com · vale até 24/12/2026');
    expect(success).toHaveBeenCalledWith('Convite enviado.');
  });

  it('e-mail inválido não chama a API', () => {
    const { el, click, submit } = setup({ state: 'NONE' });
    click('[data-owner-access-invite]');
    const input = el.querySelector('[data-owner-access-email]') as HTMLInputElement;
    input.value = 'sem-arroba';
    input.dispatchEvent(new Event('input'));
    submit();
    expect(el.textContent).toContain('Informe um e-mail válido.');
    http.expectNone(`${URL}/invite`);
  });

  it('INVITED: Reenviar cancela o pendente e convida de novo o mesmo e-mail', () => {
    const { click } = setup({ state: 'INVITED', email: 'antonio@exemplo.com' });
    click('[data-owner-access-resend]');
    http.expectOne({ url: URL, method: 'DELETE' }).flush('');
    const post = http.expectOne({ url: `${URL}/invite`, method: 'POST' });
    expect(post.request.body).toEqual({ email: 'antonio@exemplo.com' });
    post.flush({ id: 'i2' });
    http
      .expectOne({ url: URL, method: 'GET' })
      .flush({ state: 'INVITED', email: 'antonio@exemplo.com' });
    expect(success).toHaveBeenCalledWith('Convite reenviado.');
  });

  it('Reenviar: cancelou mas o novo convite falhou — relê o estado e deixa convidar de novo', () => {
    const { fixture, el, click } = setup({ state: 'INVITED', email: 'antonio@exemplo.com' });
    click('[data-owner-access-resend]');
    http.expectOne({ url: URL, method: 'DELETE' }).flush('');
    http
      .expectOne({ url: `${URL}/invite`, method: 'POST' })
      .flush({ message: 'x' }, { status: 500, statusText: 'err' });
    http.expectOne({ url: URL, method: 'GET' }).flush({ state: 'NONE' });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Sem acesso');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(el.querySelector('[data-owner-access-invite]')).not.toBeNull();
    expect(success).not.toHaveBeenCalled();
  });

  it('Reenviar falhou e a releitura também: não mostra estado nenhum, só o tentar de novo', () => {
    const { fixture, el, click } = setup({ state: 'INVITED', email: 'antonio@exemplo.com' });
    click('[data-owner-access-resend]');
    http.expectOne({ url: URL, method: 'DELETE' }).flush('');
    http
      .expectOne({ url: `${URL}/invite`, method: 'POST' })
      .flush({ message: 'x' }, { status: 500, statusText: 'err' });
    http.expectOne({ url: URL, method: 'GET' }).flush({}, { status: 503, statusText: 'down' });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')).toBeNull();
    expect(el.textContent).toContain('Tentar de novo');
  });

  it('ACTIVE: revogar pede confirmação e só então chama DELETE', () => {
    const { fixture, el, click, confirm } = setup({
      state: 'ACTIVE',
      email: 'antonio@exemplo.com',
    });
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Ativo');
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
    click('[data-owner-access-revoke]');
    confirm();
    http
      .expectOne({ url: URL, method: 'DELETE' })
      .flush({ message: 'x' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-access-state]')?.textContent?.trim()).toBe('Ativo');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });

  describe('vindo do atalho (?convidar=1)', () => {
    afterEach(() => document.body.replaceChildren());

    it('NONE: abre o formulário sozinho, com o foco no e-mail, e avisa que terminou', () => {
      const { fixture, el } = setup({ state: 'NONE' }, true);
      const input = el.querySelector('[data-owner-access-email]') as HTMLInputElement;
      expect(el.querySelector('[data-owner-access-form]')).not.toBeNull();
      expect(input.value).toBe('antonio@exemplo.com');
      expect(document.activeElement).toBe(input);
      expect(fixture.componentInstance.done).toBe(1);
    });

    it.each([
      ['INVITED', { state: 'INVITED', email: 'a@x.com' }],
      ['ACTIVE', { state: 'ACTIVE', email: 'a@x.com' }],
    ])('%s: não abre o formulário, só avisa que terminou', (_, state) => {
      const { fixture, el } = setup(state, true);
      expect(el.querySelector('[data-owner-access-form]')).toBeNull();
      expect(fixture.componentInstance.done).toBe(1);
    });

    it('sem o atalho, NONE não abre o formulário nem avisa nada', () => {
      const { fixture, el } = setup({ state: 'NONE' });
      expect(el.querySelector('[data-owner-access-form]')).toBeNull();
      expect(fixture.componentInstance.done).toBe(0);
    });
  });
});
