import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';
import { OwnerStatementEmailSettings } from '../../types/owner-statement-email.types';
import { OwnerStatementEmailSetting } from './owner-statement-email-setting';

describe('OwnerStatementEmailSetting', () => {
  let read: Subject<OwnerStatementEmailSettings>;
  let update: ReturnType<typeof vi.fn>;
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    read = new Subject();
    update = vi.fn();
    notifications = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: OwnerStatementEmailService, useValue: { settings: () => read, updateSettings: update } },
        { provide: NotificationService, useValue: notifications },
        { provide: ApiErrorService, useValue: { messageFor: (_e: unknown, f: string) => f } },
      ],
    });
  });

  function mount() {
    const fixture = TestBed.createComponent(OwnerStatementEmailSetting);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sw = () => el.querySelector('app-switch-row [role=switch]') as HTMLButtonElement | null;
    return { fixture, el, sw };
  }

  it('só aparece depois de ler a chave; leitura falha = cartão some', () => {
    const { fixture, sw } = mount();
    expect(sw()).toBeNull();
    read.error(new HttpErrorResponse({ status: 404 }));
    fixture.detectChanges();
    expect(sw()).toBeNull();
  });

  it.each(LOOKS)('$look: só o visual novo guarda o lugar enquanto lê; a falha não deixa buraco', ({ next }) => {
    TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
    const { fixture, el, sw } = mount();
    expect(!!el.querySelector('section')).toBe(next);
    expect(sw()).toBeNull();
    read.error(new HttpErrorResponse({ status: 404 }));
    fixture.detectChanges();
    expect(el.querySelector('section')).toBeNull();
  });

  it('mostra o texto pedido e o estado da chave (role=switch, aria-checked)', () => {
    const { fixture, el, sw } = mount();
    read.next({ enabled: false });
    fixture.detectChanges();
    expect(el.textContent).toContain('Enviar prestação de contas por e-mail ao proprietário');
    expect(sw()?.getAttribute('role')).toBe('switch');
    expect(sw()?.getAttribute('aria-checked')).toBe('false');
  });

  it('ligar salva enabled=true e avisa com toast de sucesso', () => {
    update.mockReturnValue(of({ enabled: true }));
    const { fixture, sw } = mount();
    read.next({ enabled: false });
    fixture.detectChanges();
    sw()!.click();
    fixture.detectChanges();
    expect(update).toHaveBeenCalledWith(true);
    expect(sw()?.getAttribute('aria-checked')).toBe('true');
    expect(notifications.success).toHaveBeenCalledWith('Prestação de contas por e-mail ligada.');
  });

  it('falha ao salvar volta a chave para o estado anterior e mostra o erro', () => {
    const saving = new Subject<OwnerStatementEmailSettings>();
    update.mockReturnValue(saving);
    const { fixture, sw } = mount();
    read.next({ enabled: true });
    fixture.detectChanges();
    sw()!.click();
    fixture.detectChanges();
    expect(sw()?.getAttribute('aria-checked')).toBe('false');
    sw()!.click();
    expect(update).toHaveBeenCalledTimes(1);
    saving.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(update).toHaveBeenCalledWith(false);
    expect(sw()?.getAttribute('aria-checked')).toBe('true');
    expect(notifications.error).toHaveBeenCalled();
  });
});
