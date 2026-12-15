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
 * Cobre o sino do header:
 *  - badge escondido em 0 e limitado a "99+", com o número real no aria-label;
 *  - contrato de a11y do gatilho (aria-haspopup/aria-expanded);
 *  - clique num item marca como lida ANTES de navegar;
 *  - "marcar todas como lidas" delega ao service;
 *  - Escape fecha o painel e devolve o foco ao gatilho.
 */
describe('NotificationBell', () => {
  const item: NotificationItem = {
    id: 'n-1',
    type: 'CNH_DUE_SOON',
    typeLabel: 'CNH',
    severity: 'DANGER',
    title: 'CNH de João vence em 3 dias',
    message: 'Renove a habilitação para manter o motorista ativo.',
    entityType: 'DRIVER',
    entityId: 'd-1',
    dueDate: '2026-08-01',
    actionUrl: '/motoristas/d-1',
    read: false,
    createdAt: '2026-07-29T10:00:00Z',
  };

  let unreadCount: ReturnType<typeof signal<number>>;
  let items: ReturnType<typeof signal<NotificationItem[]>>;
  let markReadSpy: ReturnType<typeof vi.fn>;
  let markAllReadSpy: ReturnType<typeof vi.fn>;
  let listSpy: ReturnType<typeof vi.fn>;

  function configure(): void {
    unreadCount = signal(3);
    items = signal<NotificationItem[]>([item]);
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
            loading: signal(false),
            error: signal<string | null>(null),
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
    expect(panel?.getAttribute('aria-label')).toBe('Notificações recentes');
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
    // Contêiner focável é a rede de segurança quando nem o link do rodapé existe.
    expect(panel?.getAttribute('tabindex')).toBe('-1');
    expect(itemButtons(host)).toHaveLength(0);
    // Sem item nem o antigo "Ver todos os alertas" (a página virou a aba Vencimentos), o
    // contêiner focável é quem recebe o foco.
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
    expect(navigate).toHaveBeenCalledWith('/motoristas/d-1');
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it('aviso de aluguel (V151): o texto do servidor como veio, sem selo de vencimento e sem "Renovar"', async () => {
    // O backend manda outra frase para quem não tem CHARGES_FLEX; o sino só mostra o que veio.
    const notice: NotificationItem = {
      ...item,
      id: 'n-2',
      type: 'RENTAL_ENDING_SOON',
      typeLabel: 'Aluguel perto do fim',
      severity: 'WARNING',
      title: 'Aluguel termina em 7 dias',
      message: 'O aluguel de João Pedro Alves (RDC-4A21) termina em 22/12.',
      entityType: 'RENTAL',
      entityId: 'r-1',
      dueDate: '2026-12-22',
      actionUrl: '/alugueis/r-1',
    };
    items.set([notice]);
    const fixture = TestBed.createComponent(NotificationBell);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const button = itemButtons(host)[0];
    expect(button.textContent).toContain('Aluguel termina em 7 dias');
    expect(button.textContent).toContain('O aluguel de João Pedro Alves (RDC-4A21) termina em 22/12.');
    expect(button.textContent).not.toMatch(/Vence|Vencido/);
    expect(host.querySelector('[role="dialog"]')!.textContent).not.toContain('Renovar');
    button.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith('/alugueis/r-1');
  });

  it('multa achada pela consulta (FEAT-0594): título e texto do servidor, sem selo, abre as multas do carro', async () => {
    const notice: NotificationItem = {
      ...item,
      id: 'n-3',
      type: 'FINE_FOUND_BY_LOOKUP',
      typeLabel: 'Multa encontrada na consulta',
      severity: 'WARNING',
      title: 'Multa nova encontrada',
      message: 'A consulta automática encontrou 1 multa nova do Onix RTA2C81 na base nacional (SERPRO).',
      entityType: 'VEHICLE',
      entityId: 'v-1',
      dueDate: null,
      actionUrl: '/veiculos/v-1/gerencia/multas',
    };
    items.set([notice]);
    const fixture = TestBed.createComponent(NotificationBell);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const button = itemButtons(host)[0];
    expect(button.textContent).toContain('Multa nova encontrada');
    expect(button.textContent).toContain('base nacional (SERPRO)');
    expect(button.textContent).not.toMatch(/Vence|Vencido|Falta/);
    button.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith('/veiculos/v-1/gerencia/multas');
  });

  it('80% do limite de gasto do Buscar agora (FEAT-0617): item da empresa, sem selo, abre a página Multas', async () => {
    const notice: NotificationItem = {
      ...item,
      id: 'n-4',
      type: 'FINE_LOOKUP_CAP_WARNING',
      typeLabel: 'Consulta de multas perto do teto',
      severity: 'WARNING',
      title: 'Consulta de multas perto do teto do mês',
      message: 'O gasto de dezembro chegou a R$ 43,50 de R$ 50,00.',
      entityType: 'COMPANY',
      entityId: 'c-1',
      dueDate: null,
      actionUrl: '/multas',
    };
    items.set([notice]);
    const fixture = TestBed.createComponent(NotificationBell);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const button = itemButtons(host)[0];
    expect(button.textContent).toContain('perto do teto do mês');
    expect(button.textContent).not.toMatch(/Vence|Vencido|Falta/);
    button.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith('/multas');
  });

  it('busca em lote terminou (FINE_LOOKUP_COMPLETED): INFO com as contagens no texto, abre a página Multas', async () => {
    const notice: NotificationItem = {
      ...item,
      id: 'n-5',
      type: 'FINE_LOOKUP_COMPLETED',
      typeLabel: 'Busca de multas concluída',
      severity: 'INFO',
      title: 'Busca de multas concluída',
      message: '5 carros conferidos, 2 multas novas.',
      entityType: 'COMPANY',
      entityId: 'c-1',
      dueDate: null,
      actionUrl: '/multas',
    };
    items.set([notice]);
    const fixture = TestBed.createComponent(NotificationBell);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    await openPanel(fixture);

    const button = itemButtons(host)[0];
    expect(button.textContent).toContain('Busca de multas concluída');
    expect(button.textContent).toContain('2 multas novas');
    expect(button.textContent).not.toMatch(/Vence|Vencido|Falta/);
    button.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith('/multas');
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
