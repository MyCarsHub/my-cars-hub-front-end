import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';
import { OwnerStatementEmailOwner } from '../../types/owner-statement-email.types';
import { OwnerStatementEmailCard } from './owner-statement-email-card';
import { everyTestAsOwner } from '../../services/staff-access.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';

everyTestAsOwner();

describe('OwnerStatementEmailCard', () => {
  let read: Subject<OwnerStatementEmailOwner>;
  let updateOptOut: ReturnType<typeof vi.fn>;
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  const ON: OwnerStatementEmailOwner = { companyEnabled: true, hasEmail: true, optedOut: false };

  beforeEach(() => {
    read = new Subject();
    updateOptOut = vi.fn();
    notifications = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        { provide: OwnerStatementEmailService, useValue: { owner: () => read, updateOptOut } },
        { provide: NotificationService, useValue: notifications },
        { provide: ApiErrorService, useValue: { messageFor: (_e: unknown, f: string) => f } },
      ],
    });
  });

  function mount(state: OwnerStatementEmailOwner | null = ON) {
    const fixture = TestBed.createComponent(OwnerStatementEmailCard);
    fixture.componentRef.setInput('ownerId', 'o1');
    fixture.detectChanges();
    if (state) read.next(state);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sw = () => el.querySelector('[data-owner-statement-email] [role="switch"]') as HTMLButtonElement | null;
    return { fixture, el, sw };
  }

  it('leitura falha (back sem a rota): o cartão não aparece', () => {
    const { fixture, el } = mount(null);
    read.error(new HttpErrorResponse({ status: 404 }));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-statement-email]')).toBeNull();
  });

  it('recebe: chave ligada, sem avisos', () => {
    const { el, sw } = mount();
    expect(sw()?.getAttribute('role')).toBe('switch');
    expect(sw()?.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[data-owner-statement-email-no-email]')).toBeNull();
    expect(el.querySelector('[data-owner-statement-email-company-off]')).toBeNull();
    expect(el.textContent).toContain('ao fim de cada período');
  });

  it('sem e-mail no cadastro: aviso com o link para cadastrar', () => {
    const { el } = mount({ ...ON, hasEmail: false });
    const hint = el.querySelector('[data-owner-statement-email-no-email]');
    expect(hint?.textContent).toContain('Sem e-mail no cadastro');
    expect(hint?.querySelector('a')?.getAttribute('href')).toBe('/proprietarios/o1/editar');
  });

  it('empresa com a chave desligada: aviso com o caminho das Configurações', () => {
    const { el } = mount({ ...ON, companyEnabled: false });
    const hint = el.querySelector('[data-owner-statement-email-company-off]');
    expect(hint?.querySelector('a')?.getAttribute('href')).toBe('/configuracoes');
  });

  it('desligar grava optedOut=true e avisa', () => {
    updateOptOut.mockReturnValue(of({ ...ON, optedOut: true }));
    const { fixture, sw, el } = mount();
    sw()!.click();
    fixture.detectChanges();
    expect(updateOptOut).toHaveBeenCalledWith('o1', true);
    expect(sw()?.getAttribute('aria-checked')).toBe('false');
    expect(el.textContent).toContain('Pediu para não receber');
    expect(notifications.success).toHaveBeenCalled();
  });

  it('falha ao gravar volta a chave', () => {
    const answer = new Subject<OwnerStatementEmailOwner>();
    updateOptOut.mockReturnValue(answer);
    const { fixture, sw } = mount();
    sw()!.click();
    fixture.detectChanges();
    expect(sw()?.getAttribute('aria-checked')).toBe('false');
    answer.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(sw()?.getAttribute('aria-checked')).toBe('true');
    expect(notifications.error).toHaveBeenCalled();
  });
});
