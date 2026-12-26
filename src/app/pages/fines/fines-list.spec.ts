import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { FINE_SEARCH_DEBOUNCE_MS, FinesList } from './fines-list';
import { offersDriverCharge } from './fine-row';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import type { FineListItem } from '../../types/fine.types';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Lista de multas do canvas "Multas: redesenho (15/12)": linhas (iPad/computador) e cartões
 * (celular), o ⋮ com as ações, a busca do cabeçalho e o "Nova multa" como único laranja.
 */
describe('FinesList — menu de ações', () => {
  const fine: FineListItem = {
    id: 'f-1',
    vehicleId: 'v-1',
    driverId: null,
    description: 'Excesso de velocidade',
    infractionDate: '2026-01-05T10:00:00Z',
    amountCents: 19500,
    severity: 'MEDIA',
    status: 'PENDING',
    dueDate: '2026-02-05',
    createdDate: '2026-01-06T10:00:00Z',
    rentalId: 'r-1',
  };

  let items: ReturnType<typeof signal<FineListItem[]>>;
  let removeSpy: ReturnType<typeof vi.fn>;
  let errorSpy: ReturnType<typeof vi.fn>;

  function configure(): void {
    items = signal<FineListItem[]>([fine]);
    removeSpy = vi.fn().mockReturnValue(of(void 0));
    errorSpy = vi.fn();

    TestBed.configureTestingModule({
      imports: [FinesList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        // O cartão da consulta automática (FEAT-0597) tem spec própria; aqui ele some.
        { provide: FineLookupSettingsService, useValue: { get: () => throwError(() => new Error('off')) } },
        {
          provide: FinesService,
          useValue: {
            items,
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(1),
            list: vi.fn().mockReturnValue(of({ content: [fine], totalElements: 1 })),
            summary: () => throwError(() => new Error('off')),
            remove: removeSpy,
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            // A folha "quem paga" lê o carro para saber do proprietário.
            getOne: vi.fn().mockReturnValue(of({ id: 'v-1', ownerId: null })),
            list: vi.fn().mockReturnValue(
              of({
                content: [
                  { id: 'v-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix' },
                  { id: 'v-2', plate: 'GHT5K33', brand: 'renault', model: 'kwid' },
                ],
              }),
            ),
          },
        },
        // A coluna Motorista lê os nomes daqui.
        {
          provide: DriverService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [{ id: 'd-1', name: 'CARLOS MENEZES' }] })) },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: errorSpy } },
      ],
    });
  }

  /** Abre o menu de ações do escopo informado e devolve seus itens já renderizados. */
  function openMenuItems(
    fixture: { nativeElement: unknown; detectChanges: () => void },
    scope: 'mobile' | 'desktop',
  ): HTMLElement[] {
    const host = fixture.nativeElement as HTMLElement;
    const row = host.querySelector(scope === 'mobile' ? '[data-fine-card]' : '[data-fine-row]')!;
    const container = row.querySelector('app-actions-menu')!;
    container.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'));
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    configure();
  });

  it.each(['mobile', 'desktop'] as const)('o ⋮ vertical tem Editar e Excluir (%s)', (scope) => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();

    const labels = openMenuItems(fixture, scope).map((el) => el.textContent?.trim());

    expect(labels).toEqual(['Cobrar do motorista', 'Marcar como paga', 'Editar', 'Excluir']);
  });

  it('"Cobrar do motorista" e "Marcar como paga" abrem o detalhe com ?acao=cobrar / ?acao=paga', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const hrefs = openMenuItems(fixture, 'desktop').map((a) => a.getAttribute('href'));
    expect(hrefs.slice(0, 2)).toEqual(['/multas/f-1?acao=cobrar', '/multas/f-1?acao=paga']);
  });

  it('multa sem aluguel ligado: o ⋮ não oferece "Cobrar do motorista" (não há de quem cobrar)', () => {
    items.set([{ ...fine, rentalId: null, rental: null }]);
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    expect(openMenuItems(fixture, 'desktop').map((el) => el.textContent?.trim())).toEqual([
      'Marcar como paga',
      'Editar',
      'Excluir',
    ]);
  });

  it('multa paga: o ⋮ não oferece cobrar nem marcar como paga', () => {
    items.set([{ ...fine, status: 'PAID' }]);
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    expect(openMenuItems(fixture, 'desktop').map((el) => el.textContent?.trim())).toEqual(['Editar', 'Excluir']);
  });

  it('multa com quem paga a decidir: "Decidir quem paga" no ⋮ abre a folha, sem abrir a multa', async () => {
    items.set([{ ...fine, responsibilityPending: true }]);
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const menu = openMenuItems(fixture, 'desktop');
    expect(menu.map((el) => el.textContent?.trim())).toEqual([
      'Decidir quem paga',
      'Cobrar do motorista',
      'Marcar como paga',
      'Editar',
      'Excluir',
    ]);
    menu[0].click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(navigate).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-fine-responsibility-sheet')).not.toBeNull();
    // A cor só no chip, e o chip é "A decidir".
    const row = (fixture.nativeElement as HTMLElement).querySelector('[data-fine-row]')!;
    expect(row.querySelector('[data-fine-status]')?.textContent?.trim()).toBe('A decidir');
  });

  it('"Editar" aponta para a rota de edição da multa', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();

    const hrefs = openMenuItems(fixture, 'mobile')
      .filter((el): el is HTMLAnchorElement => el.tagName === 'A')
      .map((a) => a.getAttribute('href'));

    expect(hrefs).toContain('/multas/f-1/editar');
  });

  it('"Excluir" abre a confirmação e NÃO chama o service antes de confirmar', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      deleting: () => FineListItem | null;
      confirmDelete: () => void;
    };

    openMenuItems(fixture, 'mobile')
      .find((el) => el.textContent?.trim() === 'Excluir')
      ?.click();
    fixture.detectChanges();

    expect(component.deleting()?.id).toBe('f-1');
    expect(removeSpy).not.toHaveBeenCalled();

    component.confirmDelete();
    expect(removeSpy).toHaveBeenCalledWith('f-1', expect.anything());
  });

  it('erro do servidor mantém a multa na lista e mostra a mensagem inline, sem toast', () => {
    removeSpy.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { message: 'Multa já foi paga.' } }),
      ),
    );

    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      askDelete: (f: FineListItem) => void;
      confirmDelete: () => void;
    };

    component.askDelete(fine);
    component.confirmDelete();
    fixture.detectChanges();

    expect(items()).toHaveLength(1);

    const banners = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('app-alert-banner'),
    );
    expect(banners.some((b) => b.textContent?.includes('Multa já foi paga.'))).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('cartão (celular) e linha (iPad/computador) navegam pro detalhe no Espaço, com nome acessível', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const host = fixture.nativeElement as HTMLElement;

    // Celular: o cartão contém o ⋮, então não é ele o link; o link é esticado sobre o cartão.
    const card = host.querySelector('[data-fine-card]')!;
    expect(card.getAttribute('role')).toBeNull();
    expect(card.hasAttribute('tabindex')).toBe(false);
    const link = card.querySelector<HTMLAnchorElement>('a[data-fine-card-link]')!;
    expect(link.getAttribute('href')).toBe('/multas/f-1');
    expect(link.getAttribute('aria-label')).toContain('Excesso de velocidade');
    expect(link.contains(card.querySelector('app-actions-menu'))).toBe(false);

    const row = host.querySelector('[data-fine-row]');
    expect(row?.getAttribute('aria-label')).toContain('Excesso de velocidade');
    const rowSpace = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    row?.dispatchEvent(rowSpace);
    expect(rowSpace.defaultPrevented).toBe(true);
    expect(navigateSpy).toHaveBeenLastCalledWith(['/multas', 'f-1']);
  });

  it('linha do canvas: placa em texto (sem desenho), modelo, infração, motorista, vencimento, valor e chip', () => {
    items.set([{ ...fine, driverId: 'd-1', dueDate: '2099-12-22' }]);
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-fine-row]')!;
    const cells = Array.from(row.querySelectorAll('[role="cell"]')).map((c) =>
      Array.from(c.querySelectorAll('p'))
        .map((p) => p.textContent?.trim())
        .join(' | ') || (c.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(cells[0]).toBe('RTA-2C81 | Chevrolet Onix');
    expect(row.querySelector('[role="cell"] p')!.className).toContain('font-semibold');
    expect(cells[1]).toContain('Excesso de velocidade');
    expect(cells[1]).toContain('Carlos Menezes · vence 22/12'); // a linha do iPad, some no xl
    expect(cells[2]).toBe('Carlos Menezes');
    expect(cells[3]).toBe('22/12');
    expect(cells[4]).toMatch(/^R\$\s195,00$/);
    expect(cells[5]).toBe('Em aberto');
    // Sem linhas entre as informações, e o chip sem bolinha.
    expect(row.className).not.toMatch(/border-b|divide-/);
    expect(row.querySelector('[data-fine-status] [class*="rounded-full"][class*="size-"]')).toBeNull();
  });

  it('multa em aberto vencida mostra o chip "Vencida" em vermelho', () => {
    items.set([{ ...fine, dueDate: '2020-01-01' }]);
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector('[data-fine-row] app-status-chip')!;
    expect(chip.textContent?.trim()).toBe('Vencida');
    expect(chip.className).toContain('rose');
  });

  it('o único botão laranja da página é "Nova multa"', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const orange = Array.from(host.querySelectorAll('a, button')).filter((b) =>
      b.className.includes('bg-primary-500'),
    );
    expect(orange.map((b) => b.textContent?.trim())).toEqual(['Nova multa']);
  });

  it('a busca do cabeçalho vai ao servidor (q) depois de 300 ms sem digitar, da página 1', () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(FinesList);
      fixture.detectChanges();
      const list = TestBed.inject(FinesService).list as ReturnType<typeof vi.fn>;
      const host = fixture.nativeElement as HTMLElement;
      const input = host.querySelector<HTMLInputElement>('[data-fines-search]')!;
      expect(input.type).toBe('search');
      expect(input.className).toContain('text-base');
      const type = (v: string) => {
        input.value = v;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      list.mockClear();
      type('rta');
      type('rta-2c81');
      vi.advanceTimersByTime(FINE_SEARCH_DEBOUNCE_MS - 1);
      expect(list).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(list).toHaveBeenCalledTimes(1);
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'rta-2c81', page: 0 }));
      // A tela não filtra de novo por cima do servidor: o que veio, aparece.
      expect(host.querySelectorAll('[data-fine-row]').length).toBe(1);
      expect(host.textContent).not.toContain('nesta página');
    } finally {
      vi.useRealTimers();
    }
  });

  it('tiles: "Com o motorista" manda paidBy=DRIVER e "Vencem em 7 dias" manda dueWithinDays=7', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const list = TestBed.inject(FinesService).list as ReturnType<typeof vi.fn>;
    const comp = fixture.componentInstance as unknown as { selectTile: (k: string) => void };
    comp.selectTile('driver');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ paidBy: 'DRIVER', dueWithinDays: undefined }));
    expect(list.mock.lastCall?.[0].status).toBeUndefined();
    comp.selectTile('dueSoon');
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ paidBy: undefined, dueWithinDays: 7, status: 'PENDING', sort: 'due_date_asc' }),
    );
    comp.selectTile('dueSoon');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ dueWithinDays: undefined, paidBy: undefined }));
    expect(list.mock.lastCall?.[0].status).toBeUndefined();
  });

  it('ordem da página: números, cartão da busca, Lista', () => {
    const fixture = TestBed.createComponent(FinesList);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const column = host.querySelector('app-fines-kpis')!.parentElement!;
    const order = Array.from(column.children).map((c) => c.tagName.toLowerCase());
    expect(order).toEqual(['app-fines-kpis', 'app-fine-lookup-card', 'app-fine-unlisted-card', 'section']);
    // O resumo falhou neste teste: os tiles ficam em "—" e a lista segue.
    expect(host.querySelector('[data-kpi="open"]')?.textContent).toContain('—');
    expect(host.querySelectorAll('[data-fine-card]').length).toBe(1);
  });
});

describe('offersDriverCharge — quando o ⋮ oferece "Cobrar do motorista"', () => {
  const base = { status: 'PENDING' as const, rentalId: 'r-1', rental: null };

  it('em aberto, com aluguel e sem cobrança: oferece', () => {
    expect(offersDriverCharge(base)).toBe(true);
  });

  it('sem aluguel, paga, ou com cobrança viva: não oferece', () => {
    expect(offersDriverCharge({ ...base, rentalId: null })).toBe(false);
    expect(offersDriverCharge({ ...base, status: 'PAID' })).toBe(false);
    expect(offersDriverCharge({ ...base, driverCharge: { status: 'PENDING' } })).toBe(false);
  });

  it('cobrança que acabou (cancelada) não segura: oferece de novo', () => {
    expect(offersDriverCharge({ ...base, driverCharge: { status: 'CANCELED' } })).toBe(true);
  });
});
