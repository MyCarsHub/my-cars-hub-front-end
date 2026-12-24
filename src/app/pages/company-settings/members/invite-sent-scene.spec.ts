import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InviteShareService } from '../../../services/invite-share.service';
import { NotificationService } from '../../../services/notification.service';
import { stubMedia } from '../../../components/core/bottom-sheet/sheet.testing';
import { renderNext } from '../../../services/ui-next.testing';
import { InviteSentScene } from './invite-sent-scene';

const LINK = 'https://exemplo.test/convite?token=abc';

describe('InviteSentScene', () => {
  const copy = vi.fn<(text: string) => Promise<boolean>>();
  const [success, error] = [vi.fn(), vi.fn()];
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    copy.mockReset().mockResolvedValue(true);
    success.mockReset();
    error.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  function render(over: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      providers: [
        { provide: InviteShareService, useValue: { copy, whatsAppUrl: () => 'https://wa.me/?text=oi', canNativeShare: () => true, nativeShare: vi.fn() } },
        { provide: NotificationService, useValue: { success, error, info: vi.fn(), warning: vi.fn() } },
      ],
    });
    const f = renderNext(InviteSentScene, {
      email: 'olivia@exemplo.test', name: 'OLIVIA EXEMPLO', role: 'VEHICLE_OWNER', link: LINK, ...over,
    });
    const another = vi.fn();
    const closed = vi.fn();
    f.componentInstance.another.subscribe(another);
    f.componentInstance.closed.subscribe(closed);
    const root = f.nativeElement as HTMLElement;
    const button = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
    return { f, root, button, another, closed };
  }

  it('diz de quem é, o que acontece agora e o que a pessoa vai ver', () => {
    const { root } = render();
    expect(root.querySelector('h2')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Convite enviado para Olivia');
    expect(root.querySelector('app-initials')!.textContent!.trim()).toBe('OE');
    expect([...root.querySelectorAll('li b')].map((b) => b.textContent!.trim())).toEqual([
      'Recebe o link agora', 'Entra com a conta Google', 'Vê só os carros dele',
    ]);
  });

  it('o link, o WhatsApp, o Compartilhar e a validade ficam sempre à vista, com um "copiar" só', () => {
    const { root, button } = render();
    expect(root.querySelector<HTMLInputElement>('[data-share-link]')!.value).toBe(LINK);
    expect(root.querySelector('[data-whatsapp-link]')!.textContent).toContain('Enviar pelo WhatsApp');
    expect(button('Compartilhar')).toBeDefined();
    expect(root.textContent).toContain('vale por 7 dias');
    expect(root.querySelector('[data-copy-link]')).toBeNull();
  });

  it('sem o nome na resposta, fala do e-mail', () => {
    expect(render({ name: '' }).root.querySelector('h2')!.textContent).toContain('para olivia@exemplo.test');
  });

  it('copiar: o certo no botão e o aviso, só depois de copiado', async () => {
    const { f, button } = render();
    button('Copiar o link').click();
    expect(success).not.toHaveBeenCalled();
    await f.whenStable();
    f.detectChanges();
    expect(copy).toHaveBeenCalledWith(LINK);
    expect(success).toHaveBeenCalledWith('Link copiado');
    expect(button('Copiar o link').getAttribute('aria-disabled')).toBe('true');
  });

  it('não deu para copiar: diz que não copiou, e o link segue ali para copiar à mão', async () => {
    copy.mockResolvedValue(false);
    const { f, root, button } = render();
    button('Copiar o link').click();
    await f.whenStable();
    f.detectChanges();
    expect(success).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-share-status]')!.textContent).toContain('Não foi possível copiar');
    expect(button('Copiar o link').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('"Convidar outra pessoa" sai da cena e recomeça; o X só fecha', async () => {
    const first = render();
    first.button('Convidar outra pessoa').click();
    await vi.waitFor(() => expect(first.another).toHaveBeenCalledTimes(1));
    expect(first.closed).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const second = render();
    second.root.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    await vi.waitFor(() => expect(second.closed).toHaveBeenCalledTimes(1));
    expect(second.another).not.toHaveBeenCalled();
  });
});
