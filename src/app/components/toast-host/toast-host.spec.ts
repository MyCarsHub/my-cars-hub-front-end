import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';

import { ToastHost } from './toast-host';
import { NotificationService } from '../../services/notification.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { SessionService } from '../../services/session.service';
import { TenantCachesService } from '../../services/tenant-caches.service';

describe('ToastHost', () => {
  let fixture: ComponentFixture<ToastHost>;
  let notifications: NotificationService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToastHost],
      providers: [
        provideAnimations(),
        provideHttpClient(),
        { provide: ImpersonationService, useValue: { active: signal(false) } },
      ],
    }).compileComponents();

    notifications = TestBed.inject(NotificationService);
    fixture = TestBed.createComponent(ToastHost);
    fixture.detectChanges();
  });

  function renderedToasts(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[role="status"]'));
  }

  it('renders each pushed variant', () => {
    notifications.push('info', 'Info msg', 0);
    notifications.push('success', 'Success msg', 0);
    notifications.push('warning', 'Warning msg', 0);
    notifications.push('error', 'Error msg', 0);
    fixture.detectChanges();

    const toasts = renderedToasts();
    expect(toasts.length).toBe(4);

    const text = toasts.map((el) => el.textContent ?? '');
    expect(text.some((t) => t.includes('Info msg'))).toBe(true);
    expect(text.some((t) => t.includes('Success msg'))).toBe(true);
    expect(text.some((t) => t.includes('Warning msg'))).toBe(true);
    expect(text.some((t) => t.includes('Error msg'))).toBe(true);

    // Variant classes are applied via the container class binding.
    expect(toasts[0].className).toContain('bg-blue-50');
    expect(toasts[1].className).toContain('bg-emerald-50');
    expect(toasts[2].className).toContain('bg-amber-50');
    expect(toasts[3].className).toContain('bg-red-50');
  });

  it('com contagem: o anel e os segundos, sem X, e o tempo espera com o dedo ou o foco no aviso', () => {
    const left = signal(5000);
    const hold = vi.fn();
    const run = vi.fn();
    notifications.push('success', 'Aluguel excluído', 0, { label: 'Desfazer', run }, { total: 5000, left, hold });
    fixture.detectChanges();
    const [toast] = renderedToasts();
    const ring = toast.querySelector<HTMLElement>('[data-countdown]')!;
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(ring.textContent!.trim()).toBe('5');
    left.set(2400);
    fixture.detectChanges();
    expect(ring.textContent!.trim()).toBe('3');
    expect(toast.querySelectorAll('button')).toHaveLength(1);

    toast.dispatchEvent(new Event('pointerdown'));
    toast.dispatchEvent(new Event('pointerup'));
    toast.querySelector('button')!.dispatchEvent(new Event('focusin', { bubbles: true }));
    toast.querySelector('button')!.dispatchEvent(new Event('focusout', { bubbles: true }));
    expect(hold.mock.calls.map((c) => c[0])).toEqual([true, false, true, false]);

    toast.querySelector('button')!.click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(notifications.notifications()).toHaveLength(0);
  });

  it('no visual novo é a pílula da prancha, opaca: branca no escuro e preta no claro, em todos os tipos', () => {
    for (const kind of ['info', 'success', 'warning', 'error'] as const) {
      notifications.push(kind, kind, 0);
    }
    fixture.detectChanges();
    for (const toast of renderedToasts()) {
      expect([...toast.classList]).toEqual(
        expect.arrayContaining(['next:bg-black', 'next:text-white', 'next:dark:bg-white', 'next:dark:text-black']),
      );
    }
  });

  it('o botão do aviso faz a ação e fecha o aviso; sem ação não há botão', () => {
    let undone = 0;
    notifications.push('success', 'Sem ação', 0);
    notifications.push('success', 'Saiu da lista', 0, { label: 'Desfazer', run: () => undone++ });
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('[data-toast-action]');
    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent.trim()).toBe('Desfazer');
    buttons[0].click();
    fixture.detectChanges();
    expect(undone).toBe(1);
    expect(notifications.notifications().map((n) => n.message)).toEqual(['Sem ação']);
  });

  it('no visual novo, texto comprido põe o botão embaixo; texto curto o deixa ao lado', () => {
    const action = { label: 'Desfazer', run: () => undefined };
    notifications.push('success', 'Multa paga', 0, action);
    notifications.push('success', 'Convite do proprietário cancelado, e o acesso dele terminou.', 0, action);
    fixture.detectChanges();
    const [short, long] = renderedToasts();
    const button = (toast: HTMLElement) => toast.querySelector('[data-toast-action]')!.classList;
    expect(short.classList).not.toContain('next:flex-wrap');
    expect(button(short)).not.toContain('next:order-1');
    expect(long.classList).toContain('next:flex-wrap');
    expect(button(long)).toContain('next:order-1');
  });

  it('sair da conta e trocar de empresa tiram da tela os avisos da anterior; o que vem depois fica', () => {
    const caches = TestBed.inject(TenantCachesService);
    notifications.push('success', 'Motorista Exemplo salvo', 0);
    caches.resetAll();
    expect(notifications.notifications()).toEqual([]);
    notifications.push('success', 'Motorista Exemplo salvo', 0);
    TestBed.inject(SessionService).clear();
    notifications.push('warning', 'Entre de novo', 0);
    expect(notifications.notifications().map((n) => n.message)).toEqual(['Entre de novo']);
  });

  it('dismisses a toast when the close button is clicked', () => {
    notifications.push('info', 'Dismiss me', 0);
    fixture.detectChanges();

    expect(renderedToasts().length).toBe(1);

    const closeButton = fixture.nativeElement.querySelector(
      'button[aria-label^="Fechar notificação"]',
    ) as HTMLButtonElement;
    expect(closeButton).toBeTruthy();

    closeButton.click();
    fixture.detectChanges();

    expect(notifications.notifications().length).toBe(0);
  });

  it('renders nothing when there are no notifications', () => {
    expect(renderedToasts().length).toBe(0);
  });

  describe('por cima das folhas (visual novo)', () => {
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    let calls: string[];

    beforeEach(() => {
      calls = [];
      proto['showPopover'] = () => calls.push('show');
      proto['hidePopover'] = () => calls.push('hide');
    });
    afterEach(() => {
      delete proto['showPopover'];
      delete proto['hidePopover'];
      Reflect.deleteProperty(Element.prototype, 'animate');
      vi.unstubAllGlobals();
      document.documentElement.classList.remove('ui-next');
    });

    const layer = () => fixture.nativeElement.firstElementChild as HTMLElement;
    const sheetOpens = () => {
      const sheet = document.createElement('div');
      document.body.append(sheet);
      sheet.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
      sheet.remove();
    };

    it('o aviso entra na camada do topo, e sobe de novo quando uma folha abre depois', () => {
      document.documentElement.classList.add('ui-next');
      notifications.push('info', 'Salvo', 0);
      fixture.detectChanges();
      TestBed.tick();
      expect(layer().getAttribute('popover')).toBe('manual');
      expect(calls).toContain('show');

      const before = calls.length;
      sheetOpens();
      expect(calls.length).toBeGreaterThan(before);
    });

    it.each([
      { name: 'visual novo: sobe e sai para baixo', next: true, reduced: false, move: 'next' },
      { name: 'visual novo com movimento reduzido: parado', next: true, reduced: true, move: 'still' },
      { name: 'visual de hoje: como sempre', next: false, reduced: false, move: null },
    ])('$name', ({ next, reduced, move }) => {
      vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
      document.documentElement.classList.toggle('ui-next', next);
      notifications.push('info', 'Salvo', 0);
      fixture.detectChanges();
      expect(fixture.componentInstance['toasts']()[0].move).toBe(move);
      vi.unstubAllGlobals();
    });

    it.each([
      { name: 'com movimento reduzido entra e sai parado', reduced: true },
      { name: 'sem ele, os dois se movem', reduced: false },
    ])('$name', async ({ reduced }) => {
      const animate = vi.fn(() => ({ play: vi.fn(), pause: vi.fn(), cancel: vi.fn(), finish: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
      Object.assign(Element.prototype, { animate });
      vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
      document.documentElement.classList.add('ui-next');
      notifications.push('info', 'Salvo', 0);
      fixture.detectChanges();
      expect(animate.mock.calls.length > 0).toBe(!reduced);
      notifications.dismiss(notifications.notifications()[0].id);
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
      // Quem sai animado ainda está na página; parado, some na hora.
      expect(renderedToasts()).toHaveLength(reduced ? 0 : 1);
    });

    it('sem aviso na tela, folha nenhuma mexe nele', () => {
      document.documentElement.classList.add('ui-next');
      sheetOpens();
      expect(calls).toEqual([]);
    });

    it('visual de hoje: nada muda', () => {
      notifications.push('info', 'Salvo', 0);
      fixture.detectChanges();
      TestBed.tick();
      sheetOpens();
      expect(layer().hasAttribute('popover')).toBe(false);
      expect(calls).toEqual([]);
    });
  });
});
