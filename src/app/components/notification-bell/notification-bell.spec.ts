import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { NotificationBell } from './notification-bell';
import { NotificationFeedService } from '../../services/notification-feed.service';
import type { NotificationItem } from '../../types/notification-feed.types';


/** O painel é baixado na primeira abertura (`import()`): clica no sino e espera ele aparecer. */
async function openPanel(fixture: {
  detectChanges(): void;
  whenStable(): Promise<unknown>;
  nativeElement: HTMLElement;
}): Promise<void> {
  fixture.nativeElement.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click();
  await waitFor(fixture, '[role="dialog"]');
}

/** Espera um seletor existir (chunks baixados com `import()`), sem relógio fixo. */
async function waitFor(
  fixture: { detectChanges(): void; whenStable(): Promise<unknown>; nativeElement: HTMLElement },
  selector: string,
): Promise<void> {
  fixture.detectChanges();
  for (let i = 0; i < 200 && !fixture.nativeElement.querySelector(selector); i++) {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 5));
    fixture.detectChanges();
  }
}

/**
 * Cobre o sino do header (prancha SimplesC):
 *  - badge escondido em 0 e limitado a "99+", com o número real no aria-label;
 *  - lista em Novas e Anteriores, ícone por tipo, uma linha e o tempo relativo;
 *  - estados vazio, carregando e erro;
 *  - contrato de a11y do gatilho (aria-haspopup/aria-expanded);
 *  - clique num item marca como lida ANTES de navegar;
 *  - "marcar todas como lidas" delega ao service;
 *  - Escape fecha o painel e devolve o foco ao gatilho.
 */
describe('NotificationBell', () => {
  const item: NotificationItem = {
    id: 'n-1',
    type: 'FINE_FOUND_BY_LOOKUP',
    typeLabel: 'Multa encontrada na consulta',
    severity: 'WARNING',
    title: 'Multa nova · Onix QWE-1234',
    message: 'Avançar sinal vermelho em 14/12, R$ 293,47.',
    entityType: 'VEHICLE',
    entityId: 'v-1',
    dueDate: null,
    actionUrl: '/veiculos/v-1/gerencia/multas',
    category: 'EVENT',
    read: false,
    createdAt: '2026-07-29T10:00:00Z',
  };

  let unreadCount: ReturnType<typeof signal<number>>;
  let items: ReturnType<typeof signal<NotificationItem[]>>;
  let markReadSpy: ReturnType<typeof vi.fn>;
  let markAllReadSpy: ReturnType<typeof vi.fn>;
  let listSpy: ReturnType<typeof vi.fn>;
  let loading: ReturnType<typeof signal<boolean>>;
  let error: ReturnType<typeof signal<string | null>>;

  function configure(): void {
    unreadCount = signal(3);
    items = signal<NotificationItem[]>([item]);
    loading = signal(false);
    error = signal<string | null>(null);
    markReadSpy = vi.fn().mockReturnValue(of(void 0));
    markAllReadSpy = vi.fn().mockReturnValue(of({ count: 3 }));
    listSpy = vi.fn().mockReturnValue(of({ content: [item], page: 0, size: 10, total: 1 }));

    TestBed.configureTestingModule({
      imports: [NotificationBell],
      providers: [
        provideRouter([]),
        {
          provide: NotificationFeedService,
          useValue: {
            items,
            loading,
            error,
            unreadCount,
            list: listSpy,
            markRead: markReadSpy,
            markAllRead: markAllReadSpy,
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 3 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
          },
        },
      ],
    });
  }

  function trigger(host: HTMLElement): HTMLButtonElement {
    const el = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
    if (!el) throw new Error('trigger não renderizado');
    return el;
  }

  /** Botões de notificação do painel (a lista, sem o cromo do cabeçalho/rodapé). */
  function itemButtons(host: HTMLElement): HTMLButtonElement[] {
    return Array.from(host.querySelectorAll<HTMLButtonElement>('[role="dialog"] ul li button'));
  }

  beforeEach(() => {
    // Sem papel no token: o painel é só de notificações (as abas têm spec próprio).
    sessionStorage.clear();
    TestBed.resetTestingModule();
    configure();
  });

  it('esconde o badge quando não há não lidas', async () => {
    unreadCount.set(0);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(trigger(host).querySelector('[data-bell-count]')).toBeNull();
    expect(trigger(host).getAttribute('aria-label')).toBe('Notificações, nenhuma não lida');
  });

  it('renderiza "99+" acima de 99 mas mantém o número real no aria-label', async () => {
    unreadCount.set(128);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(trigger(host).textContent?.trim()).toContain('99+');
    expect(trigger(host).getAttribute('aria-label')).toBe('Notificações, 128 não lidas');
  });

  it('abre o painel e reflete o estado em aria-expanded', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(trigger(host).getAttribute('aria-expanded')).toBe('false');

    await openPanel(fixture);

    expect(trigger(host).getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    expect(listSpy).toHaveBeenCalled();
  });

  /**
   * AXE `aria-required-children`: o painel carrega cabeçalho, botão de "marcar
   * todas", skeleton e estado vazio — nada disso é item de menu. O painel é um
   * diálogo rotulado e a lista é uma `<ul>` de verdade.
   */
  it('não usa role=menu/menuitem no painel — é um diálogo rotulado com lista', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(host.querySelector('[role="menuitem"]')).toBeNull();

    const panel = host.querySelector('[role="dialog"]');
    expect(panel?.getAttribute('aria-label')).toBe('Notificações');
    expect(panel?.querySelectorAll('ul > li')).toHaveLength(1);
  });

  it('move o foco para o primeiro item ao abrir o painel', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(document.activeElement).not.toBe(itemButtons(host)[0]);

    await openPanel(fixture);

    expect(document.activeElement).toBe(itemButtons(host)[0]);
  });

  it('sem notificações o foco ainda entra no painel (primeiro item focável)', async () => {
    items.set([]);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const panel = host.querySelector('[role="dialog"]');
    // Contêiner focável é a rede de segurança quando não há item na lista.
    expect(panel?.getAttribute('tabindex')).toBe('-1');
    expect(itemButtons(host)).toHaveLength(0);
    expect(document.activeElement).toBe(panel);
  });

  it('clicar num item marca como lida e navega para o actionUrl', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    itemButtons(host)[0]?.click();
    fixture.detectChanges();

    expect(markReadSpy).toHaveBeenCalledWith('n-1');
    expect(navigate).toHaveBeenCalledWith('/veiculos/v-1/gerencia/multas');
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  /** Cada tipo de evento tem o seu ícone e abre o seu `actionUrl`; tipo novo cai no sino genérico. */
  for (const [type, icon, url] of [
    ['FINE_FOUND_BY_LOOKUP', 'multa', '/veiculos/v-1/gerencia/multas'],
    ['FINE_LOOKUP_COMPLETED', 'busca', '/multas'],
    ['FINE_LOOKUP_CAP_WARNING', 'limite', '/multas'],
    ['FINE_LOOKUP_PRICE_CHANGE', 'preco', '/multas'],
    ['FINE_LOOKUP_PRICE_CHANGE_CANCELED', 'preco', '/multas'],
    ['RENTAL_CHARGE_NO_LINK', 'link', '/alugueis/r-1'],
    ['RENTAL_ENDED_STILL_ACTIVE', 'aluguel', '/alugueis/r-1'],
    ['TIPO_QUE_AINDA_NAO_EXISTE', 'sino', '/dashboard'],
  ] as const) {
    it(`${type}: ícone "${icon}", uma linha de texto e abre ${url}`, async () => {
      items.set([{ ...item, id: `n-${type}`, type: type as NotificationItem['type'], actionUrl: url }]);
      const fixture = TestBed.createComponent(NotificationBell);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      await openPanel(fixture);

      const button = itemButtons(host)[0];
      expect(button.querySelector('[data-bell-icon]')?.getAttribute('data-bell-icon')).toBe(icon);
      expect(button.textContent).toContain(item.title);
      // Uma linha só: a mensagem longa e o selo de vencimento ficaram de fora (prancha SimplesC).
      expect(button.textContent).not.toContain(item.message);
      expect(button.textContent).not.toMatch(/Vence|Vencido|Falta/);
      button.click();
      fixture.detectChanges();
      expect(navigate).toHaveBeenCalledWith(url);
    });
  }

  it('agrupa em Novas (não lidas) e Anteriores (lidas), sem pintar o fundo da não lida', async () => {
    items.set([
      { ...item, id: 'a', title: 'Multa nova', read: false },
      { ...item, id: 'b', title: 'Busca concluída', read: true },
      { ...item, id: 'c', title: 'Aluguel acabou', read: false },
    ]);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const section = (key: string) => host.querySelector(`[data-bell-section="${key}"]`)!;
    const titles = (key: string) =>
      Array.from(section(key).querySelectorAll('li button')).map((b) => b.textContent!.trim());

    expect(section('novas').querySelector('h3')!.textContent!.trim()).toBe('Novas');
    expect(section('anteriores').querySelector('h3')!.textContent!.trim()).toBe('Anteriores');
    expect(titles('novas')).toEqual([expect.stringContaining('Multa nova'), expect.stringContaining('Aluguel acabou')]);
    expect(titles('anteriores')).toEqual([expect.stringContaining('Busca concluída')]);

    // "Marcar todas como lidas" mora no grupo Novas, e só nele.
    expect(section('novas').textContent).toContain('Marcar todas como lidas');
    expect(section('anteriores').textContent).not.toContain('Marcar todas como lidas');

    // Não lida em negrito; nenhum fundo pintado na linha.
    const unread = section('novas').querySelector<HTMLElement>('li button')!;
    const read = section('anteriores').querySelector<HTMLElement>('li button')!;
    expect(unread.querySelector('.font-bold')).not.toBeNull();
    expect(read.querySelector('.font-bold')).toBeNull();
    for (const row of [unread, read]) expect(row.className).not.toMatch(/(^|\s)(dark:)?bg-primary/);
  });

  it('sem nada não lido, o grupo Novas e o "Marcar todas" somem', async () => {
    items.set([{ ...item, read: true }]);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    expect(host.querySelector('[data-bell-section="novas"]')).toBeNull();
    expect(host.querySelector('[data-bell-section="anteriores"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Marcar todas como lidas');
  });

  it('mostra o tempo relativo da criação ("há 2 h", "ontem")', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000 - 60_000).toISOString();
    const yesterday = new Date(Date.now() - 30 * 3_600_000).toISOString();
    items.set([
      { ...item, id: 'a', createdAt: twoHoursAgo },
      { ...item, id: 'b', createdAt: yesterday, read: true },
    ]);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    expect(itemButtons(host)[0].textContent).toContain('há 2 h');
    expect(itemButtons(host)[1].textContent).toContain('ontem');
  });

  it('lista vazia: "Nenhuma notificação" (prancha SimplesC)', async () => {
    items.set([]);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const empty = host.querySelector('[data-bell-empty]')!;
    expect(empty.textContent).toContain('Nenhuma notificação');
    expect(empty.textContent).toContain('Multas e avisos de aluguel aparecem aqui.');
  });

  it('carregando: esqueleto, sem estado vazio', async () => {
    items.set([]);
    loading.set(true);
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    expect(host.querySelector('[data-bell-loading]')).not.toBeNull();
    expect(host.querySelector('[data-bell-empty]')).toBeNull();
  });

  it('erro: mensagem com "Tentar de novo", que recarrega a lista', async () => {
    items.set([]);
    error.set('Não foi possível carregar as notificações.');
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const box = host.querySelector('[data-bell-error]')!;
    expect(box.getAttribute('role')).toBe('alert');
    expect(box.textContent).toContain('Não foi possível carregar as notificações.');
    const calls = listSpy.mock.calls.length;
    box.querySelector('button')!.click();
    expect(listSpy.mock.calls.length).toBe(calls + 1);
  });

  it('o botão Fechar fecha o painel e devolve o foco ao gatilho', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    host.querySelector<HTMLButtonElement>('button[aria-label="Fechar notificações"]')!.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger(host));
  });

  it('"Marcar todas como lidas" delega ao service', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Marcar todas como lidas',
    );
    button?.click();

    expect(markAllReadSpy).toHaveBeenCalled();
  });

  it('Escape fecha o painel e devolve o foco ao gatilho', async () => {
    const fixture = TestBed.createComponent(NotificationBell);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const panel = host.querySelector('[role="dialog"]');
    panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger(host));
  });
});
